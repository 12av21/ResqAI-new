import React, { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';
import { getRoleDashboardPath, useResQ } from '../../context/ResQContext';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { firebaseUser, userProfile, authReady, authBusy, authError, signInWithGoogle } =
    useResQ();

  useEffect(() => {
    if (authReady && firebaseUser && userProfile) {
      const intent = searchParams.get('intent');
      if (intent === 'sos') {
        navigate('/citizen', { replace: true });
      } else {
        navigate(getRoleDashboardPath(userProfile.role), { replace: true });
      }
    }
  }, [authReady, firebaseUser, userProfile, navigate, searchParams]);

  const handleGoogleLogin = async () => {
    const profile = await signInWithGoogle();
    if (profile) {
      const intent = searchParams.get('intent');
      navigate(intent === 'sos' ? '/citizen' : getRoleDashboardPath(profile.role), {
        replace: true,
      });
    }
  };

  return (
    <PublicLayout>
      <section className="py-16 bg-[#F4F7FB] min-h-[75vh] flex items-center">
        <div className="max-w-md w-full mx-auto px-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 space-y-6">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 rounded-xl bg-[#0A223C] text-white flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6 text-[#F97066]" />
              </div>
              <h1 className="font-display font-bold text-2xl text-[#0A223C]">
                Sign In to ResQAI
              </h1>
              <p className="text-sm text-slate-600">
                Authenticate with your Google account to access your assigned Citizen, Responder,
                Authority, or Admin workspace.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs font-medium text-[#B42318]">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleLogin()}
              className="w-full py-3 px-4 rounded-xl bg-[#0A223C] text-white text-sm font-bold hover:bg-[#102E52] disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <span>{authBusy ? 'Signing in...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
              <div className="flex items-start gap-2">
                <Lock className="w-4 h-4 text-[#0A223C] shrink-0 mt-0.5" />
                <span>
                  New accounts start with the Citizen role automatically. Self-elevation of
                  privileged roles is blocked by database security rules.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#067647] shrink-0 mt-0.5" />
                <span>
                  Need Responder or Authority credentials? Ask your regional Admin to assign your
                  role from the Admin Console after signing in once.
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
