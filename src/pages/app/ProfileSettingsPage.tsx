import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Save, Shield, UserCog } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { useResQ } from '../../context/ResQContext';
import { USER_ROLE_LABELS } from '../../types/domain';

export const ProfileSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { userProfile, updateUserProfileDetails, signOutUser } = useResQ();

  const [displayName, setDisplayName] = useState(userProfile?.displayName ?? '');
  const [phone, setPhone] = useState(userProfile?.phone ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setDisplayName(userProfile.displayName);
      setPhone(userProfile.phone ?? '');
    }
  }, [userProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    try {
      await updateUserProfileDetails(displayName.trim(), phone.trim() || null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Operator Profile & Security Settings"
      subtitle="Manage your contact details and verify your role-based access permissions"
    >
      <div className="max-w-2xl space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0A223C] text-white flex items-center justify-center">
                <UserCog className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-[#0A223C]">
                  {userProfile?.displayName}
                </h2>
                <p className="text-xs text-slate-500">{userProfile?.email}</p>
              </div>
            </div>
            {userProfile && (
              <span className="px-3 py-1 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-bold text-[#1D4ED8]">
                Role: {USER_ROLE_LABELS[userProfile.role]}
              </span>
            )}
          </div>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Emergency Contact Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1-555-0199"
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Contact Details'}
            </button>
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-xs text-slate-600">
          <h3 className="font-display font-bold text-sm text-[#0A223C] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#067647]" />
            Firestore Role-Based Security Summary
          </h3>
          <p>
            Your role ({userProfile ? USER_ROLE_LABELS[userProfile.role] : 'Citizen'}) and account
            active status are enforced server-side in Firestore Security Rules. Self-escalation of
            privileges is blocked; only verified Administrators can assign Responder, Authority, or
            Admin roles.
          </p>
          <button
            type="button"
            onClick={() => void signOutUser().then(() => navigate('/'))}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#FECDCA] text-[#B42318] font-semibold hover:bg-[#FEF3F2] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out of Session
          </button>
        </div>
      </div>
    </AppShell>
  );
};
