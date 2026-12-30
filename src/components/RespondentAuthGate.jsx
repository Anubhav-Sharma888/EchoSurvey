import React, { useState } from 'react';
import { ShieldCheck, Loader2, AlertCircle, Lock, Leaf } from 'lucide-react';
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
    <div className="space-y-5">
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
          <Leaf className="h-3.5 w-3.5" />
          Verified Survey Invite · {itemCount} Items
        </div>

        <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-900">
          {survey?.title || 'Invited EchoSurvey'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Sign in with your Google (Gmail) account to verify your identity before beginning. Your
          verified email is attached to your response and delivered privately to the survey creator
          only.
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Supports <strong>Hands-Free Voice</strong> &amp; <strong>Manual Tap</strong>. You can
            also download your own PDF copy after submitting.
          </span>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800 ring-1 ring-emerald-200">
            {info}
          </div>
        )}

        <div className="mt-5 space-y-4">
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            Sign in with Google to Start Survey
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="mx-3 text-[11px] font-medium text-slate-400">or use email</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <form onSubmit={handleEmail} className="space-y-2.5">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your.email@gmail.com"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 characters)"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[46px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {authMode === 'signup' ? 'Create Account & Continue' : 'Sign In with Email'}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500">
            {authMode === 'signin' ? (
              <>
                First time using email?{' '}
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className="font-semibold text-emerald-700 underline"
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
                  className="font-semibold text-emerald-700 underline"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
