import React, { useState } from 'react';
import { ShieldCheck, Loader2, AlertCircle, Lock, AudioLines } from 'lucide-react';
import { signInWithGoogle, signInWithEmail, signUpWithEmail } from '../services/supabaseClient.js';

export default function RespondentAuthGate({ survey }) {
  const [authMode, setAuthMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const itemCount = (survey?.questions_config?.sections || [])
    .flatMap((s) => s.items)
    .filter((i) => i.required).length;

  const handleGoogle = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle(`/s/${survey.slug}`);
    } catch (err) {
      setError(err?.message || 'Unable to start Google Sign-In.');
      setBusy(false);
    }
  };

  const handleEmail = async (e) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and password (min 6 characters).');
      return;
    }
    setBusy(true);
    setError('');
    setInfo('');
    try {
      if (authMode === 'signup') {
        const res = await signUpWithEmail(email, password);
        if (!res.session) {
          setInfo('Check your inbox to confirm your email, then sign in.');
        }
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setError(err?.message || 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6">
        <div className="inline-flex items-center gap-2 rounded-[6px] border border-light-primary bg-light-primary-container px-2.5 py-1 font-mono text-xs font-medium text-light-on-primary-container">
          <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
          <span>VERIFIED INVITE · {itemCount} ITEMS</span>
        </div>

        <h1 className="mt-4 font-headline text-xl font-bold leading-[26px] text-light-on-surface">
          {survey?.title || 'Invited EchoSurvey'}
        </h1>
        <p className="mt-2 font-body text-sm leading-5 text-light-on-surface-variant">
          Sign in with your Google (Gmail) account to verify your identity before beginning. Your
          verified email is attached to your response and delivered privately to the survey creator
          only.
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-[8px] border border-light-primary bg-light-primary-container p-3.5 text-xs text-light-on-primary-container">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Supports <strong>Hands-Free Voice</strong> &amp; <strong>Manual Tap</strong>. You can
            also download your own checked PDF copy locally after submitting.
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-[8px] border border-light-on-error-container/20 bg-light-error-container p-3 text-xs text-light-on-error-container"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="mt-4 rounded-[8px] border border-light-success/25 bg-light-success-container p-3 text-xs text-light-on-success-container">
            {info}
          </div>
        )}

        <div className="mt-5 space-y-4">
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Sign in with Google to Start Survey</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-light-outline" />
            <span className="mx-3 font-mono text-[11px] font-medium text-light-on-surface-variant">
              OR EMAIL
            </span>
            <div className="flex-grow border-t border-light-outline" />
          </div>

          <form onSubmit={handleEmail} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your.email@gmail.com"
              className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-body text-sm text-light-on-surface focus:border-light-primary"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 characters)"
              className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-body text-sm text-light-on-surface focus:border-light-primary"
            />
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[48px] w-full items-center justify-center rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary disabled:opacity-50"
            >
              {authMode === 'signup' ? 'Create Account & Continue' : 'Sign In with Email'}
            </button>
          </form>

          <p className="text-center font-body text-xs text-light-on-surface-variant">
            {authMode === 'signin' ? (
              <>
                First time using email?{' '}
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className="font-semibold text-light-primary underline"
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className="font-semibold text-light-primary underline"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </section>
    </div>
  );
}
