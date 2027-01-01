// Firebase Cloud Messaging HTTP v1 client using server-side Service Account JWT
// Never expose FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY to clients.

interface FcmSendResult {
  ok: boolean;
  unregistered?: boolean;
  error?: string;
}

let cachedToken: { token: string; expiresAtMs: number } | null = null;

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const normalized = pem.replace(/\\n/g, '\n');
  const body = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getFirebaseAccessToken(clientEmail: string, privateKeyPem: string): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAtMs > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${claim}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput)
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson?.access_token) {
    throw new Error(tokenJson?.error_description ?? 'Failed to obtain Firebase OAuth token');
  }

  cachedToken = {
    token: tokenJson.access_token,
    expiresAtMs: Date.now() + Number(tokenJson.expires_in ?? 3500) * 1000,
  };
  return cachedToken.token;
}

export function isFcmConfigured(): boolean {
  return Boolean(
    Deno.env.get('FIREBASE_PROJECT_ID') &&
      Deno.env.get('FIREBASE_CLIENT_EMAIL') &&
      Deno.env.get('FIREBASE_PRIVATE_KEY')
  );
}

export async function sendFcmMessage(params: {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<FcmSendResult> {
  const projectId = Deno.env.get('FIREBASE_PROJECT_ID');
  const clientEmail = Deno.env.get('FIREBASE_CLIENT_EMAIL');
  const privateKey = Deno.env.get('FIREBASE_PRIVATE_KEY');

  if (!projectId || !clientEmail || !privateKey) {
    return { ok: false, error: 'FCM_NOT_CONFIGURED' };
  }

  try {
    const accessToken = await getFirebaseAccessToken(clientEmail, privateKey);
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token: params.token,
            notification: {
              title: params.title,
              body: params.body,
            },
            data: params.data ?? {},
            webpush: {
              fcm_options: {
                link: params.data?.url ?? '/',
              },
            },
          },
        }),
      }
    );

    if (res.ok) {
      return { ok: true };
    }

    const errJson = await res.json().catch(() => ({}));
    const errCode =
      errJson?.error?.details?.[0]?.errorCode ||
      errJson?.error?.status ||
      `HTTP_${res.status}`;
    const unregistered =
      errCode === 'UNREGISTERED' ||
      errCode === 'NOT_FOUND' ||
      errCode === 'INVALID_ARGUMENT';

    return {
      ok: false,
      unregistered,
      error: `${errCode}: ${errJson?.error?.message ?? 'FCM send failed'}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'FCM network error',
    };
  }
}
