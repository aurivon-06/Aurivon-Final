import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { isFcmConfigured, sendFcmMessage } from './fcm.ts';

export type NotificationCategory = 'order_updates' | 'payment_updates' | 'promotional_updates' | 'platform_updates';

export interface NotificationDispatchInput {
  eventId: string;
  eventType: string;
  recipientUserId: string;
  title: string;
  message: string;
  category: NotificationCategory;
  url?: string;
  data?: Record<string, string>;
}

/**
 * Enqueues an idempotent notification event into `notification_outbox` + `notifications`
 * and performs immediate best-effort FCM dispatch for the recipient's active devices.
 */
export async function emitNotification(
  admin: SupabaseClient,
  input: NotificationDispatchInput
): Promise<void> {
  const payloadData: Record<string, string> = {
    ...(input.data ?? {}),
    eventType: input.eventType,
    url: input.url ?? '/',
  };

  const { data: outboxId, error } = await admin.rpc('enqueue_notification_event', {
    p_event_id: input.eventId,
    p_event_type: input.eventType,
    p_recipient_user_id: input.recipientUserId,
    p_title: input.title,
    p_message: input.message,
    p_data: payloadData,
  });

  if (error || !outboxId) {
    return; // Duplicate event_id or enqueue error — never throw into payment/order critical path
  }

  await dispatchOutboxRow(admin, {
    id: outboxId,
    event_type: input.eventType,
    recipient_user_id: input.recipientUserId,
    category: input.category,
    title: input.title,
    message: input.message,
    data: payloadData,
    attempts: 0,
  });
}

export async function dispatchOutboxRow(
  admin: SupabaseClient,
  row: {
    id: string;
    event_type: string;
    recipient_user_id: string;
    category?: NotificationCategory;
    title: string;
    message: string;
    data: Record<string, string>;
    attempts: number;
  }
): Promise<'sent' | 'failed' | 'skipped'> {
  const category: NotificationCategory =
    row.category ??
    (row.event_type.startsWith('payment_') || row.event_type.startsWith('refund_')
      ? 'payment_updates'
      : row.event_type.startsWith('admin_') || row.event_type.startsWith('seller_')
      ? 'platform_updates'
      : 'order_updates');

  const { data: prefs } = await admin
    .from('notification_preferences')
    .select('push_enabled, order_updates, payment_updates, promotional_updates, platform_updates')
    .eq('user_id', row.recipient_user_id)
    .maybeSingle();

  if (prefs && (!prefs.push_enabled || prefs[category] === false)) {
    await admin
      .from('notification_outbox')
      .update({ status: 'skipped', processed_at: new Date().toISOString() })
      .eq('id', row.id);
    return 'skipped';
  }

  if (!isFcmConfigured()) {
    // Keep pending for retry once Firebase server secrets are configured
    return 'failed';
  }

  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('id, fcm_token')
    .eq('user_id', row.recipient_user_id)
    .eq('is_active', true);

  if (!subs || subs.length === 0) {
    await admin
      .from('notification_outbox')
      .update({ status: 'skipped', processed_at: new Date().toISOString() })
      .eq('id', row.id);
    return 'skipped';
  }

  let anySent = false;
  let lastError = '';

  for (const sub of subs) {
    const res = await sendFcmMessage({
      token: sub.fcm_token,
      title: row.title,
      body: row.message,
      data: row.data,
    });
    if (res.ok) {
      anySent = true;
    } else {
      lastError = res.error ?? 'FCM send failed';
      if (res.unregistered) {
        await admin
          .from('push_subscriptions')
          .update({ is_active: false })
          .eq('id', sub.id);
      }
    }
  }

  const nextAttempts = row.attempts + 1;
  if (anySent) {
    await admin
      .from('notification_outbox')
      .update({
        status: 'sent',
        attempts: nextAttempts,
        processed_at: new Date().toISOString(),
        error_message: null,
      })
      .eq('id', row.id);
    return 'sent';
  }

  const backoffMinutes = Math.min(60, Math.pow(2, nextAttempts));
  await admin
    .from('notification_outbox')
    .update({
      status: 'failed',
      attempts: nextAttempts,
      next_attempt_at: new Date(Date.now() + backoffMinutes * 60_000).toISOString(),
      error_message: lastError.slice(0, 300),
    })
    .eq('id', row.id);
  return 'failed';
}

export async function getAdminUserIds(admin: SupabaseClient): Promise<string[]> {
  const { data } = await admin
    .from('profiles')
    .select('id')
    .in('role', ['ADMIN', 'SUPER_ADMIN'])
    .eq('account_status', 'active');
  return (data ?? []).map((r: { id: string }) => r.id);
}

/**
 * Emits idempotent Customer, per-Seller, and Admin notifications
 * strictly after verified payment capture (`orders.order_status = 'confirmed'`).
 */
export async function emitConfirmedOrderNotifications(
  admin: SupabaseClient,
  orderId: string
): Promise<void> {
  const { data: order } = await admin
    .from('orders')
    .select('id, order_number, customer_id, order_status')
    .eq('id', orderId)
    .maybeSingle();

  if (!order || order.order_status !== 'confirmed') return;

  await emitNotification(admin, {
    eventId: `payment_verified:${order.id}`,
    eventType: 'payment_verified',
    recipientUserId: order.customer_id,
    title: `Order ${order.order_number} Confirmed`,
    message: 'Your payment is verified and your jewellery order is confirmed.',
    category: 'payment_updates',
    url: '/orders',
    data: { orderId: order.id, orderNumber: order.order_number },
  });

  // Notify each seller associated with this order (isolated per seller_id)
  const { data: items } = await admin
    .from('order_items')
    .select('seller_id, quantity, jeweller_profiles!inner ( user_id, shop_name )')
    .eq('order_id', order.id);

  const sellerTotals = new Map<string, { userId: string; itemCount: number }>();
  for (const row of (items ?? []) as Array<{
    seller_id: string;
    quantity: number;
    jeweller_profiles?: { user_id?: string };
  }>) {
    const sellerUserId = row.jeweller_profiles?.user_id;
    if (!sellerUserId) continue;
    const prev = sellerTotals.get(row.seller_id) ?? { userId: sellerUserId, itemCount: 0 };
    prev.itemCount += Number(row.quantity ?? 1);
    sellerTotals.set(row.seller_id, prev);
  }

  for (const [sellerId, info] of sellerTotals.entries()) {
    await emitNotification(admin, {
      eventId: `seller_new_order:${order.id}:${sellerId}`,
      eventType: 'seller_new_order',
      recipientUserId: info.userId,
      title: `New Paid Order ${order.order_number}`,
      message: `You received a confirmed order for ${info.itemCount} item(s) from your shop.`,
      category: 'order_updates',
      url: '/jeweller/dashboard',
      data: { orderId: order.id, orderNumber: order.order_number, sellerId },
    });
  }

  const adminIds = await getAdminUserIds(admin);
  for (const adminId of adminIds) {
    await emitNotification(admin, {
      eventId: `admin_payment_captured:${order.id}:${adminId}`,
      eventType: 'admin_payment_captured',
      recipientUserId: adminId,
      title: `Payment Captured: ${order.order_number}`,
      message: `Order ${order.order_number} payment captured and confirmed.`,
      category: 'platform_updates',
      url: '/admin/orders',
      data: { orderId: order.id, orderNumber: order.order_number },
    });
  }
}

export async function emitReconciliationNotifications(
  admin: SupabaseClient,
  orderId: string
): Promise<void> {
  const { data: order } = await admin
    .from('orders')
    .select('id, order_number, customer_id')
    .eq('id', orderId)
    .maybeSingle();
  if (!order) return;

  await emitNotification(admin, {
    eventId: `payment_reconciliation:${order.id}`,
    eventType: 'payment_reconciliation',
    recipientUserId: order.customer_id,
    title: `Action Required on ${order.order_number}`,
    message: 'Payment was captured, but an item sold out. Our team is reviewing your refund.',
    category: 'payment_updates',
    url: '/orders',
    data: { orderId: order.id, orderNumber: order.order_number },
  });

  const adminIds = await getAdminUserIds(admin);
  for (const adminId of adminIds) {
    await emitNotification(admin, {
      eventId: `admin_reconciliation:${order.id}:${adminId}`,
      eventType: 'admin_reconciliation',
      recipientUserId: adminId,
      title: `Reconciliation Needed: ${order.order_number}`,
      message: `Payment captured with insufficient stock for ${order.order_number}.`,
      category: 'platform_updates',
      url: '/admin/orders',
      data: { orderId: order.id, orderNumber: order.order_number },
    });
  }
}
