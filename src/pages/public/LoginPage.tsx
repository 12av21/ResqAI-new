import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, KeyRound, Lock, Mail, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { getRoleDashboardPath, useResQ } from '../../context/ResQContext';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    firebaseUser,
    userProfile,
    authReady,
    authBusy,
    authError,
    signInWithGoogle,
    signInWithEmail,
    sendPasswordReset,
    signOutUser,
  } = useResQ();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (authReady && firebaseUser && userProfile && userProfile.active) {
      const intent = searchParams.get('intent');
      if (intent === 'sos') {
        navigate('/citizen', { replace: true });
      } else {
        navigate(getRoleDashboardPath(userProfile.role), { replace: true });
      }
    }
  }, [authReady, firebaseUser, userProfile, navigate, searchParams]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const profile = await signInWithEmail(email, password);
    if (profile && profile.active) {
      const intent = searchParams.get('intent');
      navigate(intent === 'sos' ? '/citizen' : getRoleDashboardPath(profile.role), {
        replace: true,
      });
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetSent(false);
    const ok = await sendPasswordReset(email);
    if (ok) setResetSent(true);
  };

  const handleGoogleLogin = async () => {
    const profile = await signInWithGoogle();
    if (profile && profile.active) {
      const intent = searchParams.get('intent');
      navigate(intent === 'sos' ? '/citizen' : getRoleDashboardPath(profile.role), {
        replace: true,
      });
    }
  };

  if (authReady && firebaseUser && userProfile && !userProfile.active) {
    return (
      <PublicLayout>
        <section className="py-16 bg-[#F4F7FB] min-h-[75vh] flex items-center">
          <div className="max-w-md w-full mx-auto px-4">
            <div className="bg-white border border-red-200 rounded-2xl p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-[#FEF3F2] text-[#D92D20] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h1 className="font-display font-bold text-xl text-[#0A223C]">Account Suspended</h1>
              <p className="text-sm text-slate-600">
                Access for <strong>{userProfile.email}</strong> has been suspended by an
                administrator.
              </p>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] cursor-pointer"
              >
                Sign Out & Switch Account
              </button>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <section className="py-12 bg-[#F4F7FB] min-h-[75vh] flex items-center">
        <div className="max-w-md w-full mx-auto px-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 space-y-6">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 rounded-xl bg-[#0A223C] text-white flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6 text-[#F97066]" />
              </div>
              <h1 className="font-display font-bold text-2xl text-[#0A223C]">
                {resetMode ? 'Reset Password' : 'Sign In to ResQAI'}
              </h1>
              <p className="text-sm text-slate-600">
                {resetMode
                  ? 'Enter your account email to receive a secure password reset link.'
                  : 'Sign in with email & password or Google to access your Citizen, Responder, Authority, or Admin workspace.'}
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs font-medium text-[#B42318]">
                {authError}
              </div>
            )}

            {resetSent && (
              <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-xs font-medium text-[#067647]">
                Password reset email sent to {email.trim()}. Check your inbox to set a new password.
              </div>
            )}

            {resetMode ? (
              <form onSubmit={(e) => void handlePasswordReset(e)} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="operator@resqai.org"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 px-4 rounded-xl bg-[#0A223C] text-white text-sm font-bold hover:bg-[#102E52] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{authBusy ? 'Sending...' : 'Send Password Reset Email'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetMode(false);
                    setResetSent(false);
                  }}
                  className="w-full text-center text-xs font-semibold text-[#0A223C] hover:underline cursor-pointer"
                >
                  Back to Sign In
                </button>
              </form>
            ) : (
              <>
                <form onSubmit={(e) => void handleEmailLogin(e)} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700">Password</label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(true);
                          setResetSent(false);
                        }}
                        className="text-[11px] font-semibold text-[#0A223C] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full py-3 px-4 rounded-xl bg-[#D92D20] text-white text-sm font-bold hover:bg-[#B42318] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>{authBusy ? 'Signing in...' : 'Sign In with Email'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="flex-shrink mx-3 text-[11px] font-semibold uppercase text-slate-400">
                    Or
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0A223C] text-white text-sm font-bold hover:bg-[#102E52] disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <span>Continue with Google</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}

            <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
              <p className="text-center">
                New Citizen?{' '}
                <Link to="/signup" className="text-[#D92D20] font-bold hover:underline">
                  Create a Citizen Account
                </Link>
              </p>
              <div className="flex items-start gap-2">
                <Lock className="w-4 h-4 text-[#0A223C] shrink-0 mt-0.5" />
                <span>
                  New public accounts start with the Citizen role automatically. Self-elevation of
                  privileged roles is blocked by database security rules.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#067647] shrink-0 mt-0.5" />
                <span>
                  Responder and Authority credentials are provisioned by your regional Admin from
                  the Admin Console.
                </span>
              </div>
            </div>

            <div className="text-center text-xs text-slate-500">
              By signing in you agree to the{' '}
              <Link to="/privacy" className="text-[#0A223C] font-semibold hover:underline">
                ResQAI Privacy Policy
              </Link>
              .
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
