import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabaseAdmin.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !('user' in auth) || !auth.user) {
      return errorResponse('Authentication required', 401, 'UNAUTHORISED');
    }

    const { action, fcmToken, deviceLabel, platform } = await req.json();
    const token = typeof fcmToken === 'string' ? fcmToken.trim() : '';
    if (!token || token.length < 20) {
      return errorResponse('Valid fcmToken is required', 400, 'INVALID_TOKEN');
    }

    const admin = getServiceClient();

    if (action === 'unregister') {
      await admin
        .from('push_subscriptions')
        .update({ is_active: false, last_seen_at: new Date().toISOString() })
        .eq('user_id', auth.user.id)
        .eq('fcm_token', token);

      return jsonResponse({ ok: true, unregistered: true });
    }

    if (action !== 'register') {
      return errorResponse('Unsupported action', 400);
    }

    const allowedPlatforms = new Set(['web', 'android', 'ios', 'desktop']);
    const safePlatform = allowedPlatforms.has(platform) ? platform : 'web';
    const safeLabel = typeof deviceLabel === 'string' ? deviceLabel.trim().slice(0, 120) : null;

    // Bind token exclusively to the authenticated user (reclaiming if previously used on same browser)
    const { data, error } = await admin
      .from('push_subscriptions')
      .upsert(
        {
          user_id: auth.user.id,
          fcm_token: token,
          device_label: safeLabel,
          platform: safePlatform,
          is_active: true,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'fcm_token' }
      )
      .select('id, platform, is_active')
      .single();

    if (error || !data) {
      return errorResponse(error?.message ?? 'Failed to register push token', 500);
    }

    return jsonResponse({ ok: true, subscription: data });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Server error', 500);
  }
});
