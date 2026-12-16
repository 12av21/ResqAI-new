import React, { useState } from 'react';
import { CheckCircle2, Mail, Phone, Send, ShieldAlert } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';

export const ContactPage: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (name.trim().length < 2 || !email.includes('@') || message.trim().length < 10) {
      setErrorMsg('Please enter your name, a valid email address, and at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, organization, message }),
      });
      const json = (await res.json()) as { ok?: boolean; referenceId?: string; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to deliver inquiry.');
      }
      setSubmittedRef(json.referenceId ?? 'RECEIVED');
      setName('');
      setEmail('');
      setOrganization('');
      setMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <section className="bg-[#0A223C] text-white py-14">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#FCA5A5]">
            Contact Operations
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl">
            Connect with ResQAI Command & Agency Onboarding
          </h1>
          <p className="text-base text-slate-200 max-w-2xl">
            Request responder or authority role provisioning, report technical issues, or coordinate
            regional facility integrations.
          </p>
        </div>
      </section>

      <section className="py-14 bg-[#F4F7FB]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#FEF3F2] border border-[#FECDCA] rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-[#B42318] font-bold text-sm">
                <ShieldAlert className="w-5 h-5" />
                Active Life-Threatening Emergency?
              </div>
              <p className="text-xs text-[#B42318] leading-relaxed">
                Do not use this contact form for active rescue requests. Sign in to the ResQAI
                Citizen Workspace to submit an SOS report or contact your local emergency dial
                number immediately.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#0A223C] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-[#0A223C]">Agency Onboarding Desk</p>
                  <p className="text-sm text-slate-600">operations@resqai.org</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-5 h-5 text-[#0A223C] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-[#0A223C]">24/7 Technical Coordination</p>
                  <p className="text-sm text-slate-600">+1-800-555-0199</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <h2 className="font-display font-bold text-xl text-[#0A223C] mb-4">
              Send an Operations Inquiry
            </h2>

            {submittedRef && (
              <div className="mb-4 p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] flex items-start gap-2.5 text-xs text-[#067647]">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <div>
                  <p className="font-bold">Inquiry Submitted</p>
                  <p>Reference ID: {submittedRef}. Our coordination team has received your note.</p>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs font-medium text-[#B42318]">
                {errorMsg}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Agency / Organization (Optional)
                </label>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="e.g., Metro Fire & Rescue Department"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Message *
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your onboarding request, agency role verification, or technical question..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Sending...' : 'Submit Inquiry'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
