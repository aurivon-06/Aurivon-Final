import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient, hmacSha256Hex } from '../_shared/supabaseAdmin.ts';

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

      const { error: rpcErr } = await admin.rpc('finalize_captured_payment', {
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
