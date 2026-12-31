import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Trash2, AudioLines, Share2, Loader2 } from 'lucide-react';
import defaultQuestionsConfig from './data/questions.json';
import {
  VoiceController,
  VOICE_STATES,
  isSpeechRecognitionSupported,
  warmUpAudioContext,
} from './engine/voiceController.js';
import { AudioProofRecorder } from './engine/audioRecorder.js';
import ConsentScreen from './components/ConsentScreen.jsx';
import ProfileScreen from './components/ProfileScreen.jsx';
import SurveyScreen from './components/SurveyScreen.jsx';
import FloatingVoiceBar from './components/FloatingVoiceBar.jsx';
import ReviewSubmitScreen from './components/ReviewSubmitScreen.jsx';
import ImportSurveyModal from './components/ImportSurveyModal.jsx';
import CreatorDashboardModal from './components/CreatorDashboardModal.jsx';
import HomeWorkspace from './components/HomeWorkspace.jsx';
import RespondentAuthGate from './components/RespondentAuthGate.jsx';
import { supabase, fetchSurveyBySlug } from './services/supabaseClient.js';

function getSlugFromLocation() {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/s\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

const DRAFT_STORAGE_KEY = 'ev_fdm_survey_draft_v1';
const CUSTOM_CONFIG_KEY = 'echosurvey_custom_config_v1';

function loadCustomConfig() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CUSTOM_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.sections) ? parsed : null;
  } catch {
    return null;
  }
}

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function createInitialProfile() {
  return {
    name: '',
    expertId: '',
    designation: '',
    organization: '',
    expertise: '',
    experienceYears: '',
    date: getTodayIsoDate(),
  };
}

function loadSavedDraft() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const hasResponses = parsed?.responses && Object.keys(parsed.responses).length > 0;
    const hasProfile = Boolean(parsed?.profile?.name?.trim());
    if (hasResponses || hasProfile) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const speechSupported = useMemo(() => isSpeechRecognitionSupported(), []);

  const [customConfig, setCustomConfig] = useState(() => loadCustomConfig());
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [creatorModalOpen, setCreatorModalOpen] = useState(false);
  const [authUser, setAuthUser] = useState(null);

  const [remoteSurvey, setRemoteSurvey] = useState(null);
  const [loadingRemoteSurvey, setLoadingRemoteSurvey] = useState(() =>
    Boolean(getSlugFromLocation())
  );
  const [remoteSurveyError, setRemoteSurveyError] = useState('');

  const questionsConfig =
    remoteSurvey?.questions_config || customConfig || defaultQuestionsConfig;

  const flatItems = useMemo(() => {
    const list = [];
    for (const section of questionsConfig.sections) {
      for (const item of section.items) {
        list.push({ item, section });
      }
    }
    return list;
  }, [questionsConfig]);

  const [savedDraft, setSavedDraft] = useState(() => loadSavedDraft());
  const [confirmingDiscardDraft, setConfirmingDiscardDraft] = useState(false);

  // On / start on clean HomeWorkspace; on /s/<slug> go straight to consent (after respondent sign-in gate)
  const [screen, setScreen] = useState(() => (getSlugFromLocation() ? 'consent' : 'home')); // 'home' | 'consent' | 'profile' | 'survey' | 'review'
  const [preferredMode, setPreferredMode] = useState('manual'); // 'voice' | 'manual'

  const [researchConsent, setResearchConsent] = useState(false);
  const [audioConsent, setAudioConsent] = useState(false);
  const [consentTimestamp, setConsentTimestamp] = useState(null);

  const [profile, setProfile] = useState(createInitialProfile);
  const [responses, setResponses] = useState({});
  const [additionalComments, setAdditionalComments] = useState('');
  const [currentIndex, setCurrentIndex] = useState(0);

  const [voiceState, setVoiceState] = useState(VOICE_STATES.MANUAL_IDLE);
  const [voiceLang, setVoiceLang] = useState('en-US');
  const [transcript, setTranscript] = useState({ interim: '', final: '' });
  const [voiceNotice, setVoiceNotice] = useState(null);

  const audioRecorderRef = useRef(null);
  if (!audioRecorderRef.current) {
    audioRecorderRef.current = new AudioProofRecorder();
  }

  const voiceControllerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);

  // Refs to avoid stale closures inside async VoiceController callbacks
  const latestStateRef = useRef({
    currentIndex,
    responses,
    additionalComments,
    flatItems,
  });
  latestStateRef.current = {
    currentIndex,
    responses,
    additionalComments,
    flatItems,
  };

  // Compute exact surveyPayload contract
  const surveyPayload = useMemo(() => {
    const entries = Object.values(responses);
    const voiceCount = entries.filter((e) => e.mode === 'voice').length;
    const manualCount = entries.filter((e) => e.mode === 'manual').length;

    return {
      submittedAt: null,
      consent: {
        research: Boolean(researchConsent),
        audio: Boolean(audioConsent),
        timestamp: consentTimestamp || new Date().toISOString(),
      },
      profile,
      responses,
      additionalComments,
      modeSummary: {
        voiceCount,
        manualCount,
      },
    };
  }, [researchConsent, audioConsent, consentTimestamp, profile, responses, additionalComments]);

  // Auto-save to localStorage whenever progress changes (once past consent or any input exists)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasProgress =
      screen !== 'consent' ||
      Object.keys(responses).length > 0 ||
      Boolean(profile.name.trim()) ||
      Boolean(additionalComments.trim());

    if (!hasProgress) return;

    try {
      const snapshot = {
        savedAt: new Date().toISOString(),
        screen,
        preferredMode,
        researchConsent,
        audioConsent,
        consentTimestamp,
        profile,
        responses,
        additionalComments,
        currentIndex,
      };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    screen,
    preferredMode,
    researchConsent,
    audioConsent,
    consentTimestamp,
    profile,
    responses,
    additionalComments,
    currentIndex,
  ]);

  const findNextUnansweredIndex = useCallback(
    (startFrom = 0, responsesMap = responses) => {
      for (let i = startFrom; i < flatItems.length; i += 1) {
        const { item } = flatItems[i];
        if (item.id === 'additional_comments') continue;
        if (!responsesMap[item.id]) return i;
      }
      for (let i = 0; i < startFrom; i += 1) {
        const { item } = flatItems[i];
        if (item.id === 'additional_comments') continue;
        if (!responsesMap[item.id]) return i;
      }
      return Math.min(startFrom, flatItems.length - 1);
    },
    [flatItems, responses]
  );

  const startVoiceAtIndex = useCallback(
    (idx, { skipIntro = false } = {}) => {
      const ctrl = voiceControllerRef.current;
      const entry = latestStateRef.current.flatItems[idx];
      if (!ctrl || !entry) return;
      setCurrentIndex(idx);
      setVoiceNotice(null);
      ctrl.startItem(entry.item, entry.section, { skipIntro });
    },
    []
  );

  const handleInterruptToManual = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    voiceControllerRef.current?.interruptToManual();
  }, []);

  // Initialize VoiceController once
  useEffect(() => {
    const controller = new VoiceController({
      questionsConfig,
      audioRecorder: audioRecorderRef.current,
      audioConsent,
      aiFallbackUrl: import.meta.env.VITE_SUBMIT_ENDPOINT || null,
      lang: voiceLang,
      onStateChange: (nextState) => {
        setVoiceState(nextState);
      },
      onTranscript: (t) => {
        setTranscript(t);
      },
      onNotice: (notice) => {
        setVoiceNotice(notice);
      },
      onAnswer: ({ item, value, label, note }) => {
        const { currentIndex: idx, flatItems: items } = latestStateRef.current;

        if (item.id === 'additional_comments') {
          setAdditionalComments(String(value || ''));
        } else {
          setResponses((prev) => ({
            ...prev,
            [item.id]: {
              value,
              label,
              mode: 'voice',
              note: prev[item.id]?.note || note || '',
              timestamp: new Date().toISOString(),
            },
          }));
        }

        setVoiceNotice({
          type: 'info',
          message: `Recorded ${item.id}: ${value}${label && label !== value ? ` (${label})` : ''}`,
        });

        // Auto-advance to next item in hands-free mode
        const nextIdx = idx + 1;
        if (nextIdx < items.length) {
          autoAdvanceTimerRef.current = setTimeout(() => {
            autoAdvanceTimerRef.current = null;
            startVoiceAtIndex(nextIdx, { skipIntro: true });
          }, 350);
        } else {
          controller.interruptToManual();
          setScreen('review');
        }
      },
      onCommand: (cmd) => {
        const { currentIndex: idx, flatItems: items } = latestStateRef.current;
        if (cmd === 'back') {
          const prevIdx = Math.max(0, idx - 1);
          startVoiceAtIndex(prevIdx, { skipIntro: true });
        } else if (cmd === 'skip') {
          const nextIdx = idx + 1;
          if (nextIdx < items.length) {
            startVoiceAtIndex(nextIdx, { skipIntro: true });
          } else {
            controller.interruptToManual();
            setScreen('review');
          }
        }
      },
      onComplete: () => {
        setScreen('review');
      },
    });

    voiceControllerRef.current = controller;
    return () => {
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
      controller.destroy();
    };
  }, [startVoiceAtIndex]);

  // Subscribe to Supabase Auth session for both Creator Studio and Verified Respondents
  useEffect(() => {
    let active = true;
    const applyUser = (u) => {
      if (!active) return;
      setAuthUser(u || null);
      if (u?.user_metadata?.full_name) {
        setProfile((prev) =>
          prev.name?.trim() ? prev : { ...prev, name: u.user_metadata.full_name }
        );
      }
    };
    supabase.auth.getSession().then(({ data }) => applyUser(data?.session?.user));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => applyUser(session?.user));
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  // Load shared survey automatically if opened via /s/<slug>
  useEffect(() => {
    const slug = getSlugFromLocation();
    if (!slug) return;
    let active = true;
    setLoadingRemoteSurvey(true);
    fetchSurveyBySlug(slug)
      .then((data) => {
        if (!active) return;
        if (!data) {
          setRemoteSurveyError('This survey link is closed or does not exist.');
        } else {
          setRemoteSurvey(data);
        }
      })
      .catch(() => {
        if (active) setRemoteSurveyError('Unable to load this shared survey right now.');
      })
      .finally(() => {
        if (active) setLoadingRemoteSurvey(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep audioConsent and active questionsConfig synced to VoiceController
  useEffect(() => {
    voiceControllerRef.current?.setAudioConsent(audioConsent);
  }, [audioConsent]);

  useEffect(() => {
    voiceControllerRef.current?.setLanguage(voiceLang);
  }, [voiceLang]);

  useEffect(() => {
    if (voiceControllerRef.current) {
      voiceControllerRef.current.questionsConfig = questionsConfig;
      voiceControllerRef.current._introSpoken = false;
      voiceControllerRef.current._announcedSections?.clear();
    }
  }, [questionsConfig]);

  const handleApplyCustomConfig = (newConfig) => {
    handleInterruptToManual();
    setCustomConfig(newConfig);
    setResponses({});
    setAdditionalComments('');
    setCurrentIndex(0);
    setSavedDraft(null);
    try {
      window.localStorage.setItem(CUSTOM_CONFIG_KEY, JSON.stringify(newConfig));
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    // If creator is signed in on Home, open Creator Studio immediately so they can publish & share link
    if (authUser && screen === 'home') {
      setCreatorModalOpen(true);
    } else {
      setScreen('consent');
    }
  };

  const handleResetDefaultConfig = () => {
    handleInterruptToManual();
    setCustomConfig(null);
    setResponses({});
    setAdditionalComments('');
    setCurrentIndex(0);
    setSavedDraft(null);
    try {
      window.localStorage.removeItem(CUSTOM_CONFIG_KEY);
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  // Handlers
  const handleResumeDraft = () => {
    if (!savedDraft) return;
    setResearchConsent(Boolean(savedDraft.researchConsent ?? true));
    setAudioConsent(Boolean(savedDraft.audioConsent));
    setConsentTimestamp(savedDraft.consentTimestamp || new Date().toISOString());
    setPreferredMode(savedDraft.preferredMode || 'manual');
    setProfile({ ...createInitialProfile(), ...(savedDraft.profile || {}) });
    const restoredResponses = savedDraft.responses || {};
    setResponses(restoredResponses);
    setAdditionalComments(savedDraft.additionalComments || '');
    const nextIdx = findNextUnansweredIndex(savedDraft.currentIndex || 0, restoredResponses);
    setCurrentIndex(nextIdx);
    setScreen(savedDraft.screen === 'review' ? 'review' : 'survey');
    setSavedDraft(null);
  };

  const handleDiscardDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSavedDraft(null);
  };

  const handleStartFromConsent = (mode) => {
    setPreferredMode(mode);
    setConsentTimestamp(new Date().toISOString());
    setSavedDraft(null);
    setScreen('profile');
  };

  const handleProfileChange = (key, value) => {
    setProfile((prev) => ({ ...prev, [key]: value }));
  };

  const handleProfileContinue = () => {
    const startIdx = findNextUnansweredIndex(0, responses);
    setCurrentIndex(startIdx);
    setScreen('survey');
    if (preferredMode === 'voice' && speechSupported) {
      // Unlock singleton AudioContext synchronously inside the user-gesture click stack
      warmUpAudioContext();
      // Start hands-free voice loop after screen mounts
      setTimeout(() => {
        startVoiceAtIndex(startIdx, { skipIntro: false });
      }, 150);
    }
  };

  const handleSelectAnswer = (item, value, label, mode = 'manual', { autoAdvance = true } = {}) => {
    setResponses((prev) => ({
      ...prev,
      [item.id]: {
        value,
        label,
        mode,
        note: prev[item.id]?.note || '',
        timestamp: new Date().toISOString(),
      },
    }));

    if (autoAdvance && item.type !== 'short_text') {
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        setCurrentIndex((prev) => Math.min(prev + 1, flatItems.length - 1));
      }, 220);
    }
  };

  const handleUpdateNote = (itemId, noteText) => {
    setResponses((prev) => {
      const existing = prev[itemId];
      if (!existing) {
        return {
          ...prev,
          [itemId]: {
            value: null,
            label: '',
            mode: 'manual',
            note: noteText,
            timestamp: new Date().toISOString(),
          },
        };
      }
      return {
        ...prev,
        [itemId]: {
          ...existing,
          note: noteText,
        },
      };
    });
  };

  // One-Tap Resume from FloatingVoiceBar: resumes from the next unanswered item
  const handleResumeVoice = () => {
    warmUpAudioContext();
    const nextIdx = findNextUnansweredIndex(currentIndex, responses);
    startVoiceAtIndex(nextIdx, { skipIntro: false });
  };

  const handlePauseVoice = () => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    voiceControllerRef.current?.pause();
  };

  const handleRepeatVoice = () => {
    const entry = flatItems[currentIndex];
    if (!entry) return;
    voiceControllerRef.current?.startItem(entry.item, entry.section, { skipIntro: true });
  };

  const handleBackFromBar = () => {
    const wasActive = voiceControllerRef.current?.isActive();
    const prevIdx = Math.max(0, currentIndex - 1);
    if (wasActive) {
      startVoiceAtIndex(prevIdx, { skipIntro: true });
    } else {
      handleInterruptToManual();
      setCurrentIndex(prevIdx);
    }
  };

  const handleClearDraftAfterSubmit = () => {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const stepOrder = ['consent', 'profile', 'survey', 'review'];
  const stepIdx = stepOrder.indexOf(screen);

  const isHomeLayout = screen === 'home' && !remoteSurvey;

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col">
      {/* Tactile Swiss Editorial Header */}
      <header className="sticky top-0 z-20 border-b border-light-outline bg-light-surface-container-lowest">
        <div
          className={`mx-auto flex items-center justify-between gap-3 px-4 lg:px-6 py-3 ${
            isHomeLayout ? 'max-w-[1280px]' : 'max-w-xl'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (!remoteSurvey) {
                handleInterruptToManual();
                setScreen('home');
              }
            }}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-light-on-surface text-light-surface-container-lowest">
              <AudioLines className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-headline text-sm font-bold leading-tight text-light-on-surface">
                {screen === 'home' ? 'EchoSurvey' : questionsConfig.shortTitle}
              </p>
              <p className="truncate font-mono text-[11px] font-medium text-light-on-surface-variant">
                {remoteSurvey && authUser?.email
                  ? `Verified: ${authUser.email}`
                  : 'Voice-Verified Studio'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            {!remoteSurvey && (
              <button
                type="button"
                onClick={() => setCreatorModalOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[6px] border border-light-outline bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{authUser ? 'Creator Studio' : 'Share / Login'}</span>
              </button>
            )}

            {!isHomeLayout && (
              <div className="flex items-center gap-1" aria-label="Survey step progress">
                {stepOrder.map((s, i) => (
                  <span
                    key={s}
                    className={`h-1.5 rounded-full transition-all ${
                      i === stepIdx
                        ? 'w-6 bg-light-primary'
                        : i < stepIdx
                          ? 'w-3 bg-light-primary/40'
                          : 'w-3 bg-light-outline'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main
        className={`mx-auto w-full flex-1 px-4 lg:px-6 py-6 sm:py-8 ${
          isHomeLayout ? 'max-w-[1280px]' : 'max-w-xl'
        }`}
      >
        {loadingRemoteSurvey ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-light-primary" aria-hidden="true" />
            <p className="font-body text-sm font-medium text-light-on-surface-variant">
              Loading shared survey…
            </p>
          </div>
        ) : remoteSurveyError ? (
          <div
            role="alert"
            className="rounded-[12px] border border-light-on-error-container/25 bg-light-error-container p-6 text-center text-sm text-light-on-error-container"
          >
            <p className="font-title font-semibold">{remoteSurveyError}</p>
            <a
              href="/"
              className="mt-3 inline-flex min-h-[48px] items-center justify-center rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-xs font-semibold text-light-on-primary hover:bg-light-on-primary-container"
            >
              Go to EchoSurvey Home
            </a>
          </div>
        ) : remoteSurvey && !authUser ? (
          <RespondentAuthGate survey={remoteSurvey} />
        ) : screen === 'home' && !remoteSurvey ? (
          <HomeWorkspace
            user={authUser}
            onOpenImportModal={() => setImportModalOpen(true)}
            onOpenCreatorStudio={() => setCreatorModalOpen(true)}
            onStartSampleTemplate={() => setScreen('consent')}
            onOpenSlugLink={(slug) => {
              window.location.href = `/s/${slug}`;
            }}
          />
        ) : (
          <>
        {/* Crash-recovery Resume Prompt (Tactile Swiss, real savedAt timestamp only + confirmed Discard) */}
        {savedDraft && screen === 'consent' && (
          <section
            aria-label="Resume saved draft"
            className="mb-4 rounded-[12px] border border-light-primary bg-light-primary-container p-4"
          >
            <div className="flex flex-col gap-1">
              <span className="font-mono text-[11px] font-semibold text-light-on-primary-container">
                CRASH-SAFE DRAFT FOUND
              </span>
              <p className="font-title text-sm font-semibold text-light-on-primary-container">
                Resume Previous Session?
              </p>
              <p className="font-body text-xs text-light-on-primary-container">
                <span className="font-mono-tabular font-semibold">
                  {Object.keys(savedDraft.responses || {}).length}
                </span>{' '}
                parameters rated
                {savedDraft.profile?.name ? ` · ${savedDraft.profile.name}` : ''}
                {savedDraft.savedAt
                  ? ` · Saved ${new Date(savedDraft.savedAt).toLocaleString()}`
                  : ''}
              </p>
            </div>

            {!confirmingDiscardDraft ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResumeDraft}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-xs font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Resume Session</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDiscardDraft(true)}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-label text-xs font-semibold text-light-on-surface hover:border-light-on-error-container hover:text-light-on-error-container"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Discard Draft</span>
                </button>
              </div>
            ) : (
              <div className="mt-3 rounded-[8px] border border-light-on-error-container/25 bg-light-error-container p-3">
                <p className="font-body text-xs font-medium text-light-on-error-container">
                  Permanently discard all {Object.keys(savedDraft.responses || {}).length} saved
                  answers?
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingDiscardDraft(false);
                      handleDiscardDraft();
                    }}
                    className="inline-flex min-h-[48px] sm:min-h-[40px] flex-1 items-center justify-center rounded-[6px] border border-light-on-error-container bg-light-on-error-container px-3 font-label text-xs font-semibold text-light-on-primary"
                  >
                    Yes, Discard Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDiscardDraft(false)}
                    className="inline-flex min-h-[48px] sm:min-h-[40px] items-center justify-center rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {screen === 'consent' && (
          <ConsentScreen
            questionsConfig={questionsConfig}
            isCustomConfig={Boolean(customConfig)}
            speechSupported={speechSupported}
            researchConsent={researchConsent}
            audioConsent={audioConsent}
            onResearchConsentChange={setResearchConsent}
            onAudioConsentChange={setAudioConsent}
            onStartHandsFree={() => handleStartFromConsent('voice')}
            onStartManual={() => handleStartFromConsent('manual')}
            onOpenImportModal={() => setImportModalOpen(true)}
          />
        )}

        {screen === 'profile' && (
          <ProfileScreen
            profile={profile}
            speechSupported={speechSupported}
            preferredMode={preferredMode}
            onChange={handleProfileChange}
            onBack={() => setScreen('consent')}
            onContinue={handleProfileContinue}
          />
        )}

        {screen === 'survey' && (
          <>
            <SurveyScreen
              questionsConfig={questionsConfig}
              flatItems={flatItems}
              currentIndex={currentIndex}
              responses={responses}
              additionalComments={additionalComments}
              voiceState={voiceState}
              transcript={transcript}
              voiceNotice={voiceNotice}
              speechSupported={speechSupported}
              onListenNow={() => {
                const entry = flatItems[currentIndex];
                if (entry) voiceControllerRef.current?.listenNow(entry.item, entry.section);
              }}
              onInterruptToManual={handleInterruptToManual}
              onSelectAnswer={handleSelectAnswer}
              onUpdateNote={handleUpdateNote}
              onUpdateComments={setAdditionalComments}
              onPrev={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
              onNext={() => setCurrentIndex((prev) => Math.min(flatItems.length - 1, prev + 1))}
              onJumpToIndex={(idx) => setCurrentIndex(idx)}
              onGoToReview={() => {
                handleInterruptToManual();
                setScreen('review');
              }}
            />

            <FloatingVoiceBar
              voiceState={voiceState}
              voiceLang={voiceLang}
              speechSupported={speechSupported}
              canGoBack={currentIndex > 0}
              onCycleLang={() => {
                const langs = ['en-IN', 'en-US', 'en-GB'];
                const next = langs[(langs.indexOf(voiceLang) + 1) % langs.length];
                setVoiceLang(next);
              }}
              onResumeVoice={handleResumeVoice}
              onPauseVoice={handlePauseVoice}
              onRepeat={handleRepeatVoice}
              onBack={handleBackFromBar}
            />
          </>
        )}

        {screen === 'review' && (
          <ReviewSubmitScreen
            questionsConfig={questionsConfig}
            flatItems={flatItems}
            surveyPayload={surveyPayload}
            remoteSurvey={remoteSurvey}
            respondentUser={authUser}
            sessionAudioRecorder={audioRecorderRef.current}
            onJumpToItem={(idx) => {
              setCurrentIndex(idx);
              setScreen('survey');
            }}
            onBackToSurvey={() => setScreen('survey')}
            onClearDraftAfterSubmit={handleClearDraftAfterSubmit}
          />
        )}
          </>
        )}
      </main>

      <ImportSurveyModal
        isOpen={importModalOpen}
        isCustomActive={Boolean(customConfig)}
        onClose={() => setImportModalOpen(false)}
        onApplyConfig={handleApplyCustomConfig}
        onResetDefault={handleResetDefaultConfig}
      />

      <CreatorDashboardModal
        isOpen={creatorModalOpen}
        user={authUser}
        currentQuestionsConfig={questionsConfig}
        onClose={() => setCreatorModalOpen(false)}
      />
    </div>
  );
}
