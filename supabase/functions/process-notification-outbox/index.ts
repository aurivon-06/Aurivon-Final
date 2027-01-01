import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabaseAdmin.ts';
import { dispatchOutboxRow } from '../_shared/notifications.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const cronSecret = Deno.env.get('NOTIFICATION_OUTBOX_SECRET');
    const reqSecret = req.headers.get('x-outbox-secret');
    const isCronAuthorized = Boolean(cronSecret && reqSecret && reqSecret === cronSecret);

    if (!isCronAuthorized) {
      const auth = await getAuthenticatedUser(req);
      const role = auth && 'profile' in auth ? auth.profile?.role : null;
      if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
        return errorResponse('Admin or outbox secret required', 403, 'FORBIDDEN');
      }
    }

    const admin = getServiceClient();
    const nowIso = new Date().toISOString();

    const { data: rows, error } = await admin
      .from('notification_outbox')
      .select('id, event_type, recipient_user_id, payload, attempts')
      .in('status', ['pending', 'failed'])
      .lt('attempts', 5)
      .lte('next_attempt_at', nowIso)
      .order('created_at', { ascending: true })
      .limit(50);

    if (error) {
      return errorResponse(error.message, 500);
    }

    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const row of rows ?? []) {
      const payload = (row.payload ?? {}) as {
        title?: string;
        message?: string;
        data?: Record<string, string>;
      };
      const outcome = await dispatchOutboxRow(admin, {
        id: row.id,
        event_type: row.event_type,
        recipient_user_id: row.recipient_user_id,
        title: payload.title ?? 'AURIVON Update',
        message: payload.message ?? 'You have a new update.',
        data: payload.data ?? {},
        attempts: row.attempts,
      });
      if (outcome === 'sent') sent += 1;
      else if (outcome === 'skipped') skipped += 1;
      else failed += 1;
    }

    return jsonResponse({
      processed: (rows ?? []).length,
      sent,
      failed,
      skipped,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Outbox error', 500);
  }
});
