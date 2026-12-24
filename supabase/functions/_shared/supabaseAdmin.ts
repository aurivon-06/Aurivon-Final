import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export function getServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

export async function getAuthenticatedUser(req: Request) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return { errorCode: 'NO_AUTH_HEADER' as const };

  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return { errorCode: 'EMPTY_JWT' as const };

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const apiKey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? serviceKey;
  if (!url || !serviceKey || !apiKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }

  // Verify JWT directly via Supabase Auth REST endpoint
  const userRes = await fetch(`${url}/auth/v1/user`, {
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${jwt}`,
    },
  });
  if (!userRes.ok) {
    return { errorCode: `AUTH_USER_HTTP_${userRes.status}` };
  }
  const user = await userRes.json();
  if (!user?.id) return { errorCode: 'NO_USER_ID' as const };

  const admin = getServiceClient();
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('id, role, full_name')
    .eq('id', user.id)
    .single();

  if (profErr || !profile) {
    return { errorCode: `PROFILE_LOOKUP_FAILED:${profErr?.code ?? 'NO_CODE'}:${profErr?.message ?? 'NO_ROW'}` };
  }

  return { user, profile };
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
