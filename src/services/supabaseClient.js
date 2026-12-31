import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://blardlmbwrticuqtfuxp.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_4xUWgXELyeQQfHVLJm8_xA_4rdHnCwT';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

export async function signInWithGoogle(redirectPath = null) {
  const redirectTo =
    typeof window !== 'undefined'
      ? redirectPath
        ? `${window.location.origin}${redirectPath}`
        : `${window.location.origin}${window.location.pathname}`
      : undefined;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) throw error;
  return data;
}

export async function signInWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(email, password) {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

function generateSlug(title) {
  const base = String(title || 'survey')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'survey';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${base}-${rand}`;
}

export async function publishSurvey({ title, questionsConfig, creatorId }) {
  const slug = generateSlug(title);
  const { data, error } = await supabase
    .from('surveys')
    .insert({
      creator_id: creatorId,
      slug,
      title: title || questionsConfig?.title || 'Untitled Survey',
      questions_config: questionsConfig,
      is_active: true,
    })
    .select('id, slug, title, is_active, created_at')
    .single();

  if (error) throw error;
  return data;
}

export async function fetchSurveyBySlug(slug) {
  const { data, error } = await supabase
    .from('surveys')
    .select('id, slug, title, questions_config, is_active, created_at')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function fetchCreatorSurveys(creatorId) {
  const { data, error } = await supabase
    .from('surveys')
    .select('id, slug, title, is_active, created_at, questions_config')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function toggleSurveyActive(surveyId, nextActive) {
  const { data, error } = await supabase
    .from('surveys')
    .update({ is_active: nextActive })
    .eq('id', surveyId)
    .select('id, is_active')
    .single();

  if (error) throw error;
  return data;
}

export async function fetchSurveyResponses(surveyId) {
  const { data, error } = await supabase
    .from('responses')
    .select(
      'id, survey_id, respondent_user_id, respondent_email, respondent_name, expert_id, organization, profile, responses, additional_comments, mode_summary, consent, pdf_path, audio_path, submitted_at'
    )
    .eq('survey_id', surveyId)
    .order('submitted_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function getSignedFileUrl(path) {
  if (!path) return '';
  const { data, error } = await supabase.storage
    .from('echosurvey-files')
    .createSignedUrl(path, 3600);
  if (error) throw error;
  return data?.signedUrl || '';
}

export async function downloadStorageFile(path) {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from('echosurvey-files')
    .download(path);
  if (error) throw error;
  return data;
}

export async function submitResponseToSupabase({
  surveyId,
  respondentUser,
  surveyPayload,
  pdfBlob,
  audioBlob,
  audioMimeType,
}) {
  if (!respondentUser?.id) {
    throw new Error('Please sign in with your Google or email account before submitting.');
  }

  const submissionId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  let pdfPath = null;
  if (pdfBlob) {
    const candidatePdfPath = `${surveyId}/${submissionId}/report.pdf`;
    const { error: pdfErr } = await supabase.storage
      .from('echosurvey-files')
      .upload(candidatePdfPath, pdfBlob, {
        contentType: 'application/pdf',
        upsert: false,
      });
    if (pdfErr) throw pdfErr;
    pdfPath = candidatePdfPath;
  }

  let audioPath = null;
  if (audioBlob && audioBlob.size > 0) {
    const mime = audioMimeType || audioBlob.type || 'audio/webm';
    const ext = mime.includes('mp4') ? 'm4a' : 'webm';
    const candidateAudioPath = `${surveyId}/${submissionId}/audio.${ext}`;
    const { error: audioErr } = await supabase.storage
      .from('echosurvey-files')
      .upload(candidateAudioPath, audioBlob, {
        contentType: mime,
        upsert: false,
      });
    if (!audioErr) {
      audioPath = candidateAudioPath;
    }
  }

  const profile = surveyPayload?.profile || {};
  const { error: insertErr } = await supabase.from('responses').insert({
    survey_id: surveyId,
    respondent_user_id: respondentUser.id,
    respondent_email: respondentUser.email || '',
    respondent_name: profile.name || respondentUser.user_metadata?.full_name || '',
    expert_id: profile.expertId || '',
    organization: profile.organization || '',
    profile: {
      ...profile,
      verifiedEmail: respondentUser.email || '',
    },
    responses: surveyPayload?.responses || {},
    additional_comments: surveyPayload?.additionalComments || '',
    mode_summary: surveyPayload?.modeSummary || {},
    consent: surveyPayload?.consent || {},
    pdf_path: pdfPath,
    audio_path: audioPath,
    submitted_at: surveyPayload?.submittedAt || new Date().toISOString(),
  });

  if (insertErr) throw insertErr;

  return {
    status: 'ok',
    pdfUrl: '',
    folderUrl: '',
  };
}

export function buildResponsesCsv(responsesList, questionsConfig) {
  const itemIds = (questionsConfig?.sections || [])
    .flatMap((s) => s.items)
    .map((i) => i.id)
    .filter((id) => id !== 'additional_comments');

  const headers = [
    'Submitted_At',
    'Verified_Email',
    'Expert_ID',
    'Name',
    'Designation',
    'Organization',
    'Expertise',
    'Experience_Years',
    'Voice_Count',
    'Manual_Count',
    ...itemIds,
    'Additional_Comments',
  ];

  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = [headers.map(escapeCsv).join(',')];

  for (const row of responsesList || []) {
    const p = row.profile || {};
    const r = row.responses || {};
    const m = row.mode_summary || {};
    const values = [
      row.submitted_at || '',
      row.respondent_email || p.verifiedEmail || '',
      row.expert_id || p.expertId || '',
      row.respondent_name || p.name || '',
      p.designation || '',
      row.organization || p.organization || '',
      p.expertise || '',
      p.experienceYears || '',
      m.voiceCount ?? 0,
      m.manualCount ?? 0,
      ...itemIds.map((id) => (r[id]?.label || r[id]?.value || '')),
      row.additional_comments || '',
    ];
    rows.push(values.map(escapeCsv).join(','));
  }

  return rows.join('\n');
}
