import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  isPushSupportedInBrowser,
  registerFcmPushToken,
  subscribeForegroundPush,
  unregisterFcmPushToken,
} from '../lib/firebaseMessaging';

export interface NotificationItem {
  id: string;
  event_type: string;
  title: string;
  message: string;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  push_enabled: boolean;
  order_updates: boolean;
  payment_updates: boolean;
  promotional_updates: boolean;
  platform_updates: boolean;
}

const DEFAULT_PREFS: NotificationPreferences = {
  push_enabled: true,
  order_updates: true,
  payment_updates: true,
  promotional_updates: false,
  platform_updates: true,
};

interface NotificationContextValue {
  notifications: NotificationItem[];
  unreadCount: number;
  preferences: NotificationPreferences;
  loading: boolean;
  pushSupported: boolean;
  pushActive: boolean;
  pushBusy: boolean;
  pushError: string;
  foregroundToast: { title: string; body: string; url?: string } | null;
  dismissToast: () => void;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  updatePreferences: (patch: Partial<NotificationPreferences>) => Promise<void>;
  enablePush: () => Promise<boolean>;
  disablePush: () => Promise<void>;
}

const TOKEN_STORAGE_KEY = 'aurivon_fcm_token_v1';
const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [activeToken, setActiveToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState('');
  const [foregroundToast, setForegroundToast] = useState<{ title: string; body: string; url?: string } | null>(null);

  useEffect(() => {
    void isPushSupportedInBrowser().then(setPushSupported);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!user || !isSupabaseConfigured) {
      setNotifications([]);
      setPreferences(DEFAULT_PREFS);
      return;
    }
    setLoading(true);
    const [{ data: notifs }, { data: prefs }] = await Promise.all([
      supabase
        .from('notifications')
        .select('id, event_type, title, message, data, read_at, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('notification_preferences')
        .select('push_enabled, order_updates, payment_updates, promotional_updates, platform_updates')
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    setNotifications((notifs as NotificationItem[]) ?? []);
    if (prefs) {
      setPreferences(prefs as NotificationPreferences);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void Promise.resolve().then(() => refreshNotifications());
  }, [refreshNotifications]);

  // Realtime in-app notification listener
  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    const channel = supabase
      .channel(`aurivon-notifs-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const next = payload.new as NotificationItem;
          setNotifications((prev) => [next, ...prev.filter((n) => n.id !== next.id)]);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user]);

  // Foreground FCM listener
  useEffect(() => {
    if (!user) return;
    let unsub: () => void = () => {};
    void subscribeForegroundPush((toast) => {
      setForegroundToast(toast);
      void refreshNotifications();
    }).then((fn) => {
      unsub = fn;
    });
    return () => unsub();
  }, [user, refreshNotifications]);

  const markAsRead = async (id: string) => {
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.id === id && !n.read_at ? { ...n, read_at: now } : n)));
    if (user && isSupabaseConfigured) {
      await supabase.from('notifications').update({ read_at: now }).eq('id', id).eq('user_id', user.id);
    }
  };

  const markAllAsRead = async () => {
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    if (user && isSupabaseConfigured) {
      await supabase
        .from('notifications')
        .update({ read_at: now })
        .eq('user_id', user.id)
        .is('read_at', null);
    }
  };

  const updatePreferences = async (patch: Partial<NotificationPreferences>) => {
    const next = { ...preferences, ...patch };
    setPreferences(next);
    if (user && isSupabaseConfigured) {
      await supabase.from('notification_preferences').upsert({ user_id: user.id, ...next });
    }
  };

  const enablePush = async () => {
    setPushError('');
    setPushBusy(true);
    try {
      const res = await registerFcmPushToken();
      if ('error' in res) {
        setPushError(res.error);
        return false;
      }
      setActiveToken(res.token);
      try {
        localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
      } catch {
        // Ignore storage error
      }
      await updatePreferences({ push_enabled: true });
      return true;
    } finally {
      setPushBusy(false);
    }
  };

  const disablePush = async () => {
    setPushError('');
    setPushBusy(true);
    try {
      await unregisterFcmPushToken(activeToken);
      setActiveToken(null);
      try {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
      await updatePreferences({ push_enabled: false });
    } finally {
      setPushBusy(false);
    }
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications]
  );

  const pushActive = Boolean(activeToken) && preferences.push_enabled;

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        preferences,
        loading,
        pushSupported,
        pushActive,
        pushBusy,
        pushError,
        foregroundToast,
        dismissToast: () => setForegroundToast(null),
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        updatePreferences,
        enablePush,
        disablePush,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}
