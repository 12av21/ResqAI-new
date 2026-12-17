import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, ShieldAlert, X } from 'lucide-react';
import { getRoleDashboardPath, useResQ } from '../context/ResQContext';
import { PWAInstallButton } from './PWAInstallButton';

const PUBLIC_NAV = [
  { label: 'About', to: '/about' },
  { label: 'Features', to: '/features' },
  { label: 'How It Works', to: '/how-it-works' },
  { label: 'Preparedness', to: '/preparedness' },
  { label: 'Contact', to: '/contact' },
];

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const { firebaseUser, userProfile, isOnline, toast, clearToast } = useResQ();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const consolePath = userProfile ? getRoleDashboardPath(userProfile.role) : '/citizen';

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F172A]">
      {!isOnline && (
        <div className="bg-[#D92D20] text-white text-xs font-semibold text-center py-2 px-4">
          Offline Mode Active — Cached preparedness guides remain available. Sign in to sync queued SOS reports.
        </div>
      )}

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A223C] text-white flex items-center justify-center">
              <ShieldAlert className="w-5 h-5 text-[#F97066]" />
            </div>
            <div className="leading-tight">
              <span className="font-display font-bold text-lg tracking-tight text-[#0A223C] block">
                ResQAI
              </span>
              <span className="text-[11px] font-medium text-slate-500 block">
                Disaster Response
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6" aria-label="Primary Navigation">
            {PUBLIC_NAV.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`text-sm font-medium whitespace-nowrap transition-colors ${
                    active ? 'text-[#D92D20] font-semibold' : 'text-slate-600 hover:text-[#0A223C]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden md:flex items-center gap-3 shrink-0">
            <PWAInstallButton variant="light" />
            {firebaseUser ? (
              <Link
                to={consolePath}
                className="px-4 py-2 rounded-lg bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] transition-colors whitespace-nowrap"
              >
                Open Console
              </Link>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/signup"
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-[#0A223C] text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Sign Up
                </Link>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-lg bg-[#D92D20] text-white text-sm font-semibold hover:bg-[#B42318] transition-colors whitespace-nowrap"
                >
                  Sign In
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
            {PUBLIC_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`block px-3 py-2 rounded-lg text-sm font-medium ${
                  pathname === item.to
                    ? 'bg-slate-100 text-[#D92D20] font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <PWAInstallButton variant="light" />
              <Link
                to={firebaseUser ? consolePath : '/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 text-center px-4 py-2.5 rounded-lg bg-[#D92D20] text-white text-sm font-semibold"
              >
                {firebaseUser ? 'Open Console' : 'Sign In'}
              </Link>
              {!firebaseUser && (
                <Link
                  to="/signup"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex-1 text-center px-4 py-2.5 rounded-lg border border-slate-300 text-[#0A223C] text-sm font-semibold"
                >
                  Sign Up
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#0A223C] text-white border border-white/15 rounded-xl px-4 py-3 shadow-lg flex items-start justify-between gap-3">
          <p className="text-xs font-medium leading-relaxed">{toast.text}</p>
          <button
            type="button"
            onClick={clearToast}
            className="text-slate-300 hover:text-white cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="bg-[#0A223C] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="md:col-span-2 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#D92D20] text-white flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <span className="font-display font-bold text-lg text-white">ResQAI</span>
              </div>
              <p className="text-sm text-slate-300 max-w-md leading-relaxed">
                AI-Powered Resilient Disaster Response System unifying offline-first SOS intake,
                geospatial command, field rescue telemetry, and missing-person verification.
              </p>
              <p className="text-xs text-slate-400">
                Emergency Operations Desk: +1-800-RESQ-911 · support@resqai.org
              </p>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
                Platform
              </h3>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/about" className="hover:text-white transition-colors">
                    About ResQAI
                  </Link>
                </li>
                <li>
                  <Link to="/features" className="hover:text-white transition-colors">
                    Features & Capabilities
                  </Link>
                </li>
                <li>
                  <Link to="/how-it-works" className="hover:text-white transition-colors">
                    How It Works
                  </Link>
                </li>
                <li>
                  <Link to="/preparedness" className="hover:text-white transition-colors">
                    Disaster Preparedness
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
                Access & Legal
              </h3>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/login" className="hover:text-white transition-colors">
                    Emergency Portal Login
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-white transition-colors">
                    Contact Operations
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-white transition-colors">
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} ResQAI Disaster Response Platform. All rights reserved.</p>
            <p>Offline-resilient Progressive Web Application</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
