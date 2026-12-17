import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, Phone, ShieldAlert, ShieldCheck, User } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { getRoleDashboardPath, useResQ } from '../../context/ResQContext';

export const SignupPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    firebaseUser,
    userProfile,
    authReady,
    authBusy,
    authError,
    signUpWithEmail,
    signInWithGoogle,
  } = useResQ();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (authReady && firebaseUser && userProfile && userProfile.active) {
      navigate(getRoleDashboardPath(userProfile.role), { replace: true });
    }
  }, [authReady, firebaseUser, userProfile, navigate]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (displayName.trim().length < 2) {
      setLocalError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!email.trim().includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    const profile = await signUpWithEmail({
      displayName: displayName.trim(),
      email: email.trim(),
      password,
      phone: phone.trim() || undefined,
    });
    if (profile) {
      navigate(getRoleDashboardPath(profile.role), { replace: true });
    }
  };

  const handleGoogleSignup = async () => {
    setLocalError(null);
    const profile = await signInWithGoogle();
    if (profile) {
      navigate(getRoleDashboardPath(profile.role), { replace: true });
    }
  };

  const errorBanner = localError || authError;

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
                Create Citizen Account
              </h1>
              <p className="text-sm text-slate-600">
                Register for offline-resilient SOS reporting, emergency alerts, and missing-person
                updates.
              </p>
            </div>

            {errorBanner && (
              <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs font-medium text-[#B42318]">
                {errorBanner}
              </div>
            )}

            <form onSubmit={(e) => void handleSignup(e)} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email Address *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="citizen@example.com"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Emergency Phone (Optional)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1-555-0199"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Password *</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Confirm Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-3 px-4 rounded-xl bg-[#D92D20] text-white text-sm font-bold hover:bg-[#B42318] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{authBusy ? 'Creating Account...' : 'Create Citizen Account'}</span>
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
              onClick={() => void handleGoogleSignup()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continue with Google</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-600">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#067647] shrink-0 mt-0.5" />
                <span>
                  All public signups initialize with the <strong>Citizen</strong> role. Privileged
                  Responder and Authority accounts are provisioned exclusively by Admins.
                </span>
              </div>
              <p className="text-center pt-1">
                Already have an account?{' '}
                <Link to="/login" className="text-[#0A223C] font-bold hover:underline">
                  Sign In
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
