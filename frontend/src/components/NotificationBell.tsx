import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, BellOff, CheckCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';

export function NotificationBell() {
  const { user } = useAuth();
  const {
    notifications,
    unreadCount,
    pushSupported,
    pushActive,
    pushBusy,
    markAsRead,
    markAllAsRead,
    enablePush,
  } = useNotifications();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (!user) return null;

  const recent = notifications.slice(0, 5);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-[#FAF8F5] text-[#252525] transition active:scale-95 hover:border-[#B38738]"
      >
        <Bell className="h-4 w-4 text-[#722631]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#722631] px-1 text-[10px] font-semibold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-[#B38738]/30 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-80">
          <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
            <span className="text-sm font-semibold text-[#252525]">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#722631] hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {pushSupported && !pushActive && (
            <div className="border-b border-neutral-100 bg-[#FAF8F5] px-4 py-2.5 text-xs">
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void enablePush()}
                className="font-medium text-[#722631] hover:underline disabled:opacity-50"
              >
                {pushBusy ? 'Enabling push...' : 'Enable push notifications on this device →'}
              </button>
            </div>
          )}

          <div className="max-h-72 divide-y divide-neutral-100 overflow-y-auto">
            {recent.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-neutral-500">
                <BellOff className="mx-auto mb-2 h-6 w-6 text-neutral-300" />
                No notifications yet.
              </div>
            ) : (
              recent.map((n) => {
                const targetUrl = typeof n.data?.url === 'string' && n.data.url.startsWith('/') ? n.data.url : '/notifications';
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      void markAsRead(n.id);
                      setOpen(false);
                      navigate(targetUrl);
                    }}
                    className={`block w-full px-4 py-3 text-left transition hover:bg-[#FAF8F5] ${
                      !n.read_at ? 'bg-[#722631]/[0.03]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-[#252525]">{n.title}</p>
                      {!n.read_at && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#722631]" />}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-neutral-600">{n.message}</p>
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-neutral-100 px-4 py-2.5 text-center">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-[#722631] hover:underline"
            >
              View all &amp; preferences
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
