import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage, deleteToken } from 'firebase/messaging';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;

export const isFirebasePushConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.messagingSenderId &&
    firebaseConfig.appId &&
    vapidKey
);

function detectPlatform(): 'web' | 'android' | 'ios' | 'desktop' {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/windows|macintosh|linux/.test(ua)) return 'desktop';
  return 'web';
}

function getFirebaseApp() {
  return getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
}

export async function isPushSupportedInBrowser(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return false;
  }
  if (!isFirebasePushConfigured) return false;
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

export async function registerFcmPushToken(): Promise<{ token: string } | { error: string }> {
  if (!isSupabaseConfigured) {
    return { error: 'Supabase is not configured.' };
  }
  if (!isFirebasePushConfigured || !vapidKey) {
    return { error: 'Firebase Web Push configuration is not set yet.' };
  }
  const supported = await isPushSupportedInBrowser();
  if (!supported) {
    return { error: 'Push notifications are not supported in this browser.' };
  }

  if (Notification.permission === 'denied') {
    return {
      error:
        'Notifications are blocked in your browser. Tap the site-settings/lock icon in the address bar → Permissions → Notifications → Allow, then reload.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { error: 'Notification permission was not granted.' };
  }

  const swReg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const messaging = getMessaging(getFirebaseApp());
  const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: swReg });
  if (!token) {
    return { error: 'Unable to obtain FCM token.' };
  }

  const { data, error } = await supabase.functions.invoke('push-register', {
    body: {
      action: 'register',
      fcmToken: token,
      platform: detectPlatform(),
      deviceLabel: navigator.userAgent.slice(0, 80),
    },
  });

  if (error || data?.error) {
    return { error: data?.error ?? error?.message ?? 'Failed to register push token.' };
  }

  return { token };
}

export async function unregisterFcmPushToken(existingToken?: string | null): Promise<void> {
  try {
    let token = existingToken ?? null;
    if (!token && (await isPushSupportedInBrowser())) {
      const swReg = await navigator.serviceWorker.getRegistration('/');
      if (swReg && vapidKey) {
        const messaging = getMessaging(getFirebaseApp());
        token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: swReg });
        await deleteToken(messaging).catch(() => undefined);
      }
    }
    if (token && isSupabaseConfigured) {
      await supabase.functions.invoke('push-register', {
        body: { action: 'unregister', fcmToken: token },
      });
    }
  } catch {
    // Best-effort unregister
  }
}

export async function subscribeForegroundPush(
  onPayload: (payload: { title: string; body: string; url?: string }) => void
): Promise<() => void> {
  if (!(await isPushSupportedInBrowser())) return () => undefined;
  const messaging = getMessaging(getFirebaseApp());
  return onMessage(messaging, (msg) => {
    const title = msg.notification?.title ?? 'AURIVON';
    const body = msg.notification?.body ?? 'You have a new update.';
    const url = typeof msg.data?.url === 'string' && msg.data.url.startsWith('/') ? msg.data.url : '/';
    onPayload({ title, body, url });
  });
}
