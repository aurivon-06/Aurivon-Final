import { Link, useNavigate } from 'react-router-dom';
import { Bell, BellOff, CheckCheck, ArrowLeft } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { SeoHead } from '../components/SeoHead';

export function NotificationsPage() {
  const { user, profile } = useAuth();
  const {
    notifications,
    unreadCount,
    preferences,
    loading,
    pushSupported,
    pushActive,
    pushBusy,
    pushError,
    markAsRead,
    markAllAsRead,
    updatePreferences,
    enablePush,
    disablePush,
  } = useNotifications();
  const navigate = useNavigate();

  const backPath =
    profile?.role === 'ADMIN' || profile?.role === 'SUPER_ADMIN'
      ? '/admin/dashboard'
      : profile?.role === 'JEWELLER'
      ? '/jeweller/dashboard'
      : '/';

  if (!user) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <SeoHead title="Notifications | AURIVON" description="Your AURIVON notifications." canonicalPath="/notifications" noindex />
        <Bell className="mx-auto h-10 w-10 text-[#B38738]" />
        <h1 className="font-display mt-3 text-2xl font-semibold text-[#252525]">Sign In for Notifications</h1>
        <p className="mt-1 text-sm text-neutral-500">
          View order, payment, and shop alerts tailored to your account.
        </p>
        <Link
          to="/account?redirect=/notifications"
          className="mt-5 inline-block rounded-full bg-[#722631] px-6 py-2.5 text-sm font-medium text-white"
        >
          Sign In
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <SeoHead title="Notifications | AURIVON" description="Your AURIVON notifications." canonicalPath="/notifications" noindex />
      <div className="mb-4">
        <Link to={backPath} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#722631] hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {profile?.role === 'JEWELLER' ? 'Jeweller Portal' : profile?.role?.includes('ADMIN') ? 'Admin Panel' : 'Home'}
        </Link>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-neutral-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#252525] sm:text-3xl">
            Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
          </h1>
          <p className="mt-1 text-xs text-neutral-500">
            Real-time order, payment, and platform updates for your account.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllAsRead()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#722631] px-4 py-1.5 text-xs font-medium text-[#722631] hover:bg-[#722631]/5"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all as read
          </button>
        )}
      </div>

      {/* Push & Preferences Card */}
      <section className="mt-5 rounded-2xl border border-[#B38738]/30 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#252525]">Device Push Notifications</h2>
            <p className="text-xs text-neutral-500">
              {pushSupported
                ? pushActive
                  ? 'Push notifications are enabled on this device.'
                  : 'Enable browser/phone push alerts for instant order and payment updates.'
                : 'Push notifications require HTTPS and a supported browser with Firebase Web Push configured.'}
            </p>
          </div>
          {pushSupported && (
            pushActive ? (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void disablePush()}
                className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium text-[#252525] hover:bg-neutral-50 disabled:opacity-50"
              >
                {pushBusy ? 'Updating...' : 'Disable Push'}
              </button>
            ) : (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void enablePush()}
                className="rounded-full bg-[#722631] px-4 py-2 text-xs font-medium text-white hover:bg-[#581C25] disabled:opacity-50"
              >
                {pushBusy ? 'Enabling...' : 'Enable Push Notifications'}
              </button>
            )
          )}
        </div>
        {pushError && <p className="mt-2 text-xs text-red-600">{pushError}</p>}

        <div className="mt-4 grid gap-2.5 border-t border-neutral-100 pt-4 text-xs sm:grid-cols-2">
          <label className="flex cursor-pointer items-center gap-2 text-[#252525]">
            <input
              type="checkbox"
              checked={preferences.order_updates}
              onChange={(e) => void updatePreferences({ order_updates: e.target.checked })}
              className="accent-[#722631]"
            />
            Order status updates
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[#252525]">
            <input
              type="checkbox"
              checked={preferences.payment_updates}
              onChange={(e) => void updatePreferences({ payment_updates: e.target.checked })}
              className="accent-[#722631]"
            />
            Payment &amp; refund alerts
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[#252525]">
            <input
              type="checkbox"
              checked={preferences.platform_updates}
              onChange={(e) => void updatePreferences({ platform_updates: e.target.checked })}
              className="accent-[#722631]"
            />
            Shop &amp; platform alerts
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[#252525]">
            <input
              type="checkbox"
              checked={preferences.promotional_updates}
              onChange={(e) => void updatePreferences({ promotional_updates: e.target.checked })}
              className="accent-[#722631]"
            />
            Festive offers &amp; new arrivals
          </label>
        </div>
      </section>

      {/* Notification History */}
      <section className="mt-6">
        {loading ? (
          <p className="text-sm text-neutral-500">Loading notifications...</p>
        ) : notifications.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center">
            <BellOff className="mx-auto h-10 w-10 text-neutral-300" />
            <p className="mt-3 text-sm font-medium text-[#252525]">You&apos;re all caught up</p>
            <p className="mt-1 text-xs text-neutral-500">
              Notifications about orders, payments, and shop updates will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            {notifications.map((n) => {
              const targetUrl = typeof n.data?.url === 'string' && n.data.url.startsWith('/') ? n.data.url : null;
              return (
                <div
                  key={n.id}
                  onClick={() => {
                    void markAsRead(n.id);
                    if (targetUrl) navigate(targetUrl);
                  }}
                  className={`flex cursor-pointer items-start justify-between gap-3 px-4 py-3.5 transition hover:bg-[#FAF8F5] ${
                    !n.read_at ? 'bg-[#722631]/[0.03]' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-[#722631]" />}
                      <p className="text-sm font-semibold text-[#252525]">{n.title}</p>
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-600">{n.message}</p>
                    <p className="mt-1 text-[11px] text-neutral-400">
                      {new Date(n.created_at).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
