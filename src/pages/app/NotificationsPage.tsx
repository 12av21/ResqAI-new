import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Radio, Volume2 } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { formatTimestamp } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';

export const NotificationsPage: React.FC = () => {
  const {
    notifications,
    unreadNotificationCount,
    broadcasts,
    browserAlertsEnabled,
    requestBrowserAlerts,
    markNotificationsRead,
  } = useResQ();

  return (
    <AppShell
      title="Real-Time Alerts & Notifications"
      subtitle="Live SOS dispatch status changes, missing-person alerts, and official regional broadcasts"
    >
      {/* Notification Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-700">
          <Bell className="w-4 h-4 text-[#D92D20]" />
          <span>
            <strong className="text-[#0A223C] tabular-nums">{unreadNotificationCount}</strong>{' '}
            unread alert{unreadNotificationCount === 1 ? '' : 's'}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void requestBrowserAlerts()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
              browserAlertsEnabled
                ? 'bg-[#ECFDF3] border-[#ABEFC6] text-[#067647]'
                : 'bg-white border-slate-200 text-[#0A223C] hover:bg-slate-50'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            {browserAlertsEnabled ? 'Browser Push Alerts Active' : 'Enable Browser Alerts'}
          </button>
          {unreadNotificationCount > 0 && (
            <button
              type="button"
              onClick={() => void markNotificationsRead()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark All Read
            </button>
          )}
        </div>
      </div>

      {/* Active Emergency Broadcasts */}
      {broadcasts.filter((b) => b.active).length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6 space-y-3">
          <h2 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#D92D20]" />
            Active Official Emergency Broadcasts
          </h2>
          <div className="space-y-2.5">
            {broadcasts
              .filter((b) => b.active)
              .map((bc) => (
                <div
                  key={bc.id}
                  className={`p-4 rounded-xl border ${
                    bc.severity === 'CRITICAL'
                      ? 'bg-[#FEF3F2] border-[#FECDCA]'
                      : bc.severity === 'WARNING'
                        ? 'bg-[#FFFAEB] border-[#FEDF89]'
                        : 'bg-[#EFF6FF] border-[#BFDBFE]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-[#0A223C]">
                      [{bc.severity}] {bc.title}
                    </span>
                    <span className="text-[11px] text-slate-600 tabular-nums">
                      {bc.targetLocality} · {bc.language} · {formatTimestamp(bc.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{bc.message}</p>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Derived Real-Time Feed */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h2 className="font-display font-bold text-base text-[#0A223C]">
          Operational Alert Feed ({notifications.length})
        </h2>
        {notifications.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No real-time alerts received yet. New SOS updates and broadcasts appear here
            automatically.
          </p>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((n) => {
              const badgeStyle =
                n.severity === 'CRITICAL'
                  ? 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]'
                  : n.severity === 'WARNING'
                    ? 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]'
                    : n.severity === 'SUCCESS'
                      ? 'bg-[#ECFDF3] text-[#067647] border-[#ABEFC6]'
                      : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
              return (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                    n.read ? 'bg-slate-50 border-slate-200' : 'bg-white border-[#0A223C]'
                  }`}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${badgeStyle}`}
                      >
                        {n.severity}
                      </span>
                      <span className="text-xs font-bold text-[#0A223C]">{n.title}</span>
                      {!n.read && (
                        <span className="text-[10px] font-bold uppercase text-[#D92D20]">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{n.message}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {formatTimestamp(null, n.timestampMillis)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => void markNotificationsRead([n.id])}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        Mark Read
                      </button>
                    )}
                    <Link
                      to={n.linkTo}
                      onClick={() => void markNotificationsRead([n.id])}
                      className="px-3 py-1.5 rounded-lg bg-[#0A223C] text-white text-[11px] font-semibold hover:bg-[#102E52]"
                    >
                      Open
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
};
