import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient, hmacSha256Hex } from '../_shared/supabaseAdmin.ts';
import {
  emitConfirmedOrderNotifications,
  emitNotification,
  emitReconciliationNotifications,
  getAdminUserIds,
} from '../_shared/notifications.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return errorResponse('RAZORPAY_WEBHOOK_SECRET not configured', 503);
    }

    const signature = req.headers.get('x-razorpay-signature');
    const eventId = req.headers.get('x-razorpay-event-id') ?? '';
    const rawBody = await req.text();

    if (!signature) return errorResponse('Missing webhook signature', 400);

    const expectedSig = await hmacSha256Hex(webhookSecret, rawBody);
    if (expectedSig !== signature) {
      return errorResponse('Invalid webhook signature', 401, 'INVALID_WEBHOOK_SIGNATURE');
    }

    const event = JSON.parse(rawBody);
    const eventType: string = event.event;
    const paymentEntity = event.payload?.payment?.entity;
    const rzpOrderId = paymentEntity?.order_id;
    const rzpPaymentId = paymentEntity?.id;

    if (!rzpOrderId) {
      return jsonResponse({ received: true, ignored: 'No order_id on payload' });
    }

    const admin = getServiceClient();
    const { data: payment } = await admin
      .from('payments')
      .select('id, order_id, amount_paise, amount, currency, status, processed_webhook_events')
      .eq('razorpay_order_id', rzpOrderId)
      .maybeSingle();

    if (!payment) {
      return jsonResponse({ received: true, ignored: 'Unknown Razorpay order' });
    }

    const dedupKey = eventId || `${eventType}:${rzpPaymentId}`;
    if (payment.processed_webhook_events?.includes(dedupKey)) {
      return jsonResponse({ received: true, duplicate: true });
    }

    const updatedEvents = [...(payment.processed_webhook_events ?? []), dedupKey];

    if (eventType === 'payment.authorized') {
      if (payment.status === 'pending') {
        await admin
          .from('payments')
          .update({
            razorpay_payment_id: rzpPaymentId,
            status: 'authorized',
            processed_webhook_events: updatedEvents,
          })
          .eq('id', payment.id);
      } else {
        await admin
          .from('payments')
          .update({ processed_webhook_events: updatedEvents })
          .eq('id', payment.id);
      }
    } else if (eventType === 'payment.captured') {
      const expectedAmountPaise = payment.amount_paise ?? Math.round(Number(payment.amount) * 100);
      if (
        paymentEntity?.currency !== (payment.currency ?? 'INR') ||
        Number(paymentEntity?.amount) !== expectedAmountPaise
      ) {
        return errorResponse('Webhook payment amount or currency mismatch', 400, 'PAYMENT_MISMATCH');
      }

      const { data: rpcRes, error: rpcErr } = await admin.rpc('finalize_captured_payment', {
        p_order_id: payment.order_id,
        p_razorpay_order_id: rzpOrderId,
        p_razorpay_payment_id: rzpPaymentId,
        p_razorpay_signature: null,
        p_event_id: dedupKey,
        p_actor_id: null,
      });

      if (rpcErr) {
        return errorResponse(rpcErr.message, 500);
      }

      if (rpcRes?.reconciliation_required) {
        await emitReconciliationNotifications(admin, payment.order_id);
      } else {
        await emitConfirmedOrderNotifications(admin, payment.order_id);
      }
    } else if (eventType === 'payment.failed') {
      // Never regress a captured or refunded payment on a late failed event
      if (payment.status === 'pending' || payment.status === 'authorized') {
        await admin
          .from('payments')
          .update({
            razorpay_payment_id: rzpPaymentId,
            status: 'failed',
            failure_reason: paymentEntity?.error_description ?? 'Webhook reported payment failure',
            processed_webhook_events: updatedEvents,
          })
          .eq('id', payment.id);

        const { data: failedOrder } = await admin
          .from('orders')
          .select('id, order_number, customer_id')
          .eq('id', payment.order_id)
          .maybeSingle();
        if (failedOrder) {
          await emitNotification(admin, {
            eventId: `payment_failed:${failedOrder.id}:${rzpPaymentId ?? dedupKey}`,
            eventType: 'payment_failed',
            recipientUserId: failedOrder.customer_id,
            title: `Payment Failed: ${failedOrder.order_number}`,
            message: 'Your payment could not be completed. You can retry checkout anytime.',
            category: 'payment_updates',
            url: '/orders',
            data: { orderId: failedOrder.id, orderNumber: failedOrder.order_number },
          });
          const adminIds = await getAdminUserIds(admin);
          for (const adminId of adminIds) {
            await emitNotification(admin, {
              eventId: `admin_payment_failed:${failedOrder.id}:${rzpPaymentId ?? dedupKey}:${adminId}`,
              eventType: 'admin_payment_failed',
              recipientUserId: adminId,
              title: `Payment Failed: ${failedOrder.order_number}`,
              message: `Payment failed for order ${failedOrder.order_number}.`,
              category: 'platform_updates',
              url: '/admin/orders',
              data: { orderId: failedOrder.id, orderNumber: failedOrder.order_number },
            });
          }
        }
      } else {
        await admin
          .from('payments')
          .update({ processed_webhook_events: updatedEvents })
          .eq('id', payment.id);
      }
    } else if (eventType === 'refund.processed' || eventType === 'payment.refunded') {
      if (payment.status !== 'refunded') {
        await admin
          .from('payments')
          .update({ status: 'refunded', processed_webhook_events: updatedEvents })
          .eq('id', payment.id);
        await admin
          .from('orders')
          .update({ order_status: 'refunded' })
          .eq('id', payment.order_id);

        const { data: refundedOrder } = await admin
          .from('orders')
          .select('id, order_number, customer_id')
          .eq('id', payment.order_id)
          .maybeSingle();
        if (refundedOrder) {
          await emitNotification(admin, {
            eventId: `refund_processed:${refundedOrder.id}`,
            eventType: 'refund_processed',
            recipientUserId: refundedOrder.customer_id,
            title: `Refund Processed: ${refundedOrder.order_number}`,
            message: 'Your refund has been processed and will reflect in your account shortly.',
            category: 'payment_updates',
            url: '/orders',
            data: { orderId: refundedOrder.id, orderNumber: refundedOrder.order_number },
          });
          const adminIds = await getAdminUserIds(admin);
          for (const adminId of adminIds) {
            await emitNotification(admin, {
              eventId: `admin_refund_processed:${refundedOrder.id}:${adminId}`,
              eventType: 'admin_refund_processed',
              recipientUserId: adminId,
              title: `Refund Processed: ${refundedOrder.order_number}`,
              message: `Refund completed for order ${refundedOrder.order_number}.`,
              category: 'platform_updates',
              url: '/admin/orders',
              data: { orderId: refundedOrder.id, orderNumber: refundedOrder.order_number },
            });
          }
        }
      } else {
        await admin
          .from('payments')
          .update({ processed_webhook_events: updatedEvents })
          .eq('id', payment.id);
      }
    } else {
      await admin
        .from('payments')
        .update({ processed_webhook_events: updatedEvents })
        .eq('id', payment.id);
    }

    return jsonResponse({ received: true, eventType });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Webhook error', 500);
  }
});
