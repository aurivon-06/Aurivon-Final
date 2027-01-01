import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAuthenticatedUser, getServiceClient } from '../_shared/supabaseAdmin.ts';
import { emitNotification } from '../_shared/notifications.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !('user' in auth) || !auth.user) {
      return errorResponse(`Admin access required (${auth?.errorCode ?? 'UNAUTHENTICATED'})`, 403, 'FORBIDDEN');
    }
    if (!['ADMIN', 'SUPER_ADMIN'].includes(auth.profile?.role ?? '')) {
      return errorResponse(`Admin access required (role=${auth.profile?.role ?? 'none'})`, 403, 'FORBIDDEN');
    }

    const { action, targetId, status, reason, refundStatus } = await req.json();
    if (!action || !targetId) {
      return errorResponse('action and targetId are required');
    }

    const admin = getServiceClient();

    if (action === 'update_jeweller_status') {
      const { data: prev } = await admin
        .from('jeweller_profiles')
        .select('id, user_id, shop_name, verification_status, verification_note')
        .eq('id', targetId)
        .single();
      if (!prev) return errorResponse('Jeweller not found', 404);

      const { data: next, error } = await admin
        .from('jeweller_profiles')
        .update({ verification_status: status, verification_note: reason ?? null })
        .eq('id', targetId)
        .select('id, verification_status, verification_note')
        .single();

      if (error) return errorResponse(error.message, 400);

      await admin.from('admin_audit_logs').insert({
        actor_id: auth.user.id,
        actor_role: auth.profile!.role,
        action: `JEWELLER_${String(status).toUpperCase()}`,
        target_type: 'jeweller_profile',
        target_id: targetId,
        previous_state: prev,
        new_state: next,
        reason: reason ?? null,
      });

      await emitNotification(admin, {
        eventId: `seller_verification:${targetId}:${status}:${Date.now()}`,
        eventType: 'seller_verification',
        recipientUserId: prev.user_id,
        title: `Shop Verification: ${String(status).toUpperCase()}`,
        message:
          status === 'approved'
            ? `${prev.shop_name} is now approved! You can publish products on AURIVON.`
            : `Your shop status was updated to ${status}.${reason ? ` Note: ${reason}` : ''}`,
        category: 'platform_updates',
        url: '/jeweller/dashboard',
        data: { sellerId: targetId, status: String(status) },
      });

      return jsonResponse({ jeweller: next });
    }

    if (action === 'update_product_moderation') {
      const { data: prev } = await admin
        .from('products')
        .select('id, moderation_status, moderation_reason')
        .eq('id', targetId)
        .single();
      if (!prev) return errorResponse('Product not found', 404);

      const { data: next, error } = await admin
        .from('products')
        .update({ moderation_status: status, moderation_reason: reason ?? null })
        .eq('id', targetId)
        .select('id, moderation_status, moderation_reason')
        .single();

      if (error) return errorResponse(error.message, 400);

      await admin.from('admin_audit_logs').insert({
        actor_id: auth.user.id,
        actor_role: auth.profile!.role,
        action: `PRODUCT_${String(status).toUpperCase()}`,
        target_type: 'product',
        target_id: targetId,
        previous_state: prev,
        new_state: next,
        reason: reason ?? null,
      });

      return jsonResponse({ product: next });
    }

    if (action === 'review_return_request') {
      const { data: prev } = await admin
        .from('return_requests')
        .select('id, status, refund_status, admin_note')
        .eq('id', targetId)
        .single();
      if (!prev) return errorResponse('Return request not found', 404);

      const { data: next, error } = await admin
        .from('return_requests')
        .update({
          status,
          refund_status: refundStatus ?? prev.refund_status,
          admin_note: reason ?? null,
        })
        .eq('id', targetId)
        .select('id, status, refund_status, admin_note')
        .single();

      if (error) return errorResponse(error.message, 400);

      await admin.from('admin_audit_logs').insert({
        actor_id: auth.user.id,
        actor_role: auth.profile!.role,
        action: `RETURN_${String(status).toUpperCase()}`,
        target_type: 'return_request',
        target_id: targetId,
        previous_state: prev,
        new_state: next,
        reason: reason ?? null,
      });

      return jsonResponse({ returnRequest: next });
    }

    return errorResponse('Unsupported admin action');
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Admin action error', 500);
  }
});
