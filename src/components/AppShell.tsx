import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  Compass,
  HandHeart,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Radio,
  RefreshCw,
  Shield,
  ShieldAlert,
  UserCheck,
  UserCog,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { getRoleDashboardPath, useResQ } from '../context/ResQContext';
import { USER_ROLE_LABELS, UserRole } from '../types/domain';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ title, subtitle, children }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const {
    userProfile,
    effectiveRole,
    adminPreviewRole,
    setAdminPreviewRole,
    isOnline,
    offlineQueue,
    syncingQueue,
    syncOfflineQueueNow,
    unreadNotificationCount,
    broadcasts,
    signOutUser,
    toast,
    clearToast,
  } = useResQ();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dismissedBroadcastId, setDismissedBroadcastId] = useState<string | null>(null);
  const activeBroadcast = broadcasts.find((b) => b.active && b.id !== dismissedBroadcastId);

  if (userProfile && !userProfile.active) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#FEF3F2] text-[#D92D20] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#0A223C]">Account Suspended</h1>
          <p className="text-sm text-slate-600">
            Your ResQAI operator account ({userProfile.email}) has been marked inactive by an
            administrator. Contact regional command to restore access.
          </p>
          <button
            type="button"
            onClick={() => void signOutUser().then(() => navigate('/'))}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const dashboardRoute = getRoleDashboardPath(effectiveRole);

  const navItems = [
    {
      label: `${USER_ROLE_LABELS[effectiveRole]} Workspace`,
      to: dashboardRoute,
      icon: LayoutDashboard,
    },
    {
      label: 'Live Map',
      to: '/map',
      icon: MapPin,
    },
    {
      label: 'Facilities',
      to: '/facilities',
      icon: Building2,
    },
    {
      label: 'Missing Persons',
      to: '/missing',
      icon: Users,
    },
    {
      label: 'Volunteer Network',
      to: '/volunteers',
      icon: HandHeart,
    },
    {
      label: 'Notifications',
      to: '/notifications',
      icon: Bell,
      badge: unreadNotificationCount > 0 ? unreadNotificationCount : undefined,
    },
    {
      label: 'Profile Settings',
      to: '/profile',
      icon: UserCog,
    },
  ];

  const handleRolePreviewSwitch = (role: UserRole) => {
    setAdminPreviewRole(role === UserRole.ADMIN ? null : role);
    navigate(getRoleDashboardPath(role));
    setSidebarOpen(false);
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#0A223C] text-white w-64">
      <div className="px-5 h-16 flex items-center justify-between border-b border-white/10 shrink-0">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#D92D20] flex items-center justify-center">
            <ShieldAlert className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="font-display font-bold text-base tracking-tight block leading-none">
              ResQAI
            </span>
            <span className="text-[11px] text-slate-300 block mt-0.5">Operations Console</span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden text-slate-300 hover:text-white cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#D92D20] text-white font-semibold'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && (
                <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-white text-[#0A223C] tabular-nums">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}

        {userProfile?.role === UserRole.ADMIN && (
          <div className="pt-5 mt-4 border-t border-white/10 px-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              Admin View Switcher
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {[UserRole.CITIZEN, UserRole.RESPONDER, UserRole.AUTHORITY, UserRole.ADMIN].map(
                (r) => {
                  const selected = effectiveRole === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleRolePreviewSwitch(r)}
                      className={`px-2 py-1.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'bg-white text-[#0A223C]'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {USER_ROLE_LABELS[r]}
                    </button>
                  );
                }
              )}
            </div>
            {adminPreviewRole && (
              <p className="mt-2 text-[11px] text-amber-300">
                Previewing {USER_ROLE_LABELS[adminPreviewRole]} console
              </p>
            )}
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3 shrink-0">
        {userProfile && (
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4 text-slate-200" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{userProfile.displayName}</p>
              <p className="text-[11px] text-slate-300 truncate">
                {USER_ROLE_LABELS[userProfile.role]} · {userProfile.email}
              </p>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => void signOutUser().then(() => navigate('/'))}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-white/20 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-lg sm:text-xl text-[#0A223C] truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-slate-500 truncate hidden sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="light" />
            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Compass className="w-3.5 h-3.5" />
              Public Site
            </Link>
            <Link
              to="/notifications"
              className="relative p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-[#D92D20] text-white text-[10px] font-bold rounded-full tabular-nums">
                  {unreadNotificationCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        {/* Connectivity / Offline Sync Strip */}
        {(!isOnline || offlineQueue.length > 0) && (
          <div
            className={`px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs font-medium ${
              !isOnline
                ? 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
                : 'bg-[#FFFAEB] border-[#FEDF89] text-[#B54708]'
            }`}
          >
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                {!isOnline
                  ? 'Connection lost. New SOS reports are stored in IndexedDB and will auto-sync on reconnect.'
                  : `${offlineQueue.length} offline SOS report${offlineQueue.length > 1 ? 's' : ''} queued locally in IndexedDB.`}
              </span>
            </div>
            {isOnline && offlineQueue.length > 0 && (
              <button
                type="button"
                disabled={syncingQueue}
                onClick={() => void syncOfflineQueueNow()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                {syncingQueue ? 'Syncing...' : 'Sync Queue Now'}
              </button>
            )}
          </div>
        )}

        {/* Active Regional Emergency Broadcast Strip */}
        {activeBroadcast && (
          <div
            className={`px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs ${
              activeBroadcast.severity === 'CRITICAL'
                ? 'bg-[#D92D20] text-white border-[#B42318]'
                : activeBroadcast.severity === 'WARNING'
                  ? 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]'
                  : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Radio className="w-4 h-4 shrink-0" />
              <span className="font-bold">
                [{activeBroadcast.severity} · {activeBroadcast.targetLocality}] {activeBroadcast.title}:
              </span>
              <span className="truncate">{activeBroadcast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedBroadcastId(activeBroadcast.id)}
              className="opacity-80 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss broadcast"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#0A223C] text-white border border-white/15 rounded-xl px-4 py-3 shadow-lg flex items-start justify-between gap-3">
          <p className="text-xs font-medium leading-relaxed">{toast.text}</p>
          <button
            type="button"
            onClick={clearToast}
            className="text-slate-300 hover:text-white cursor-pointer"
            aria-label="Dismiss toast"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
