import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { formatINR } from '../../lib/format';
import { AdminLayout } from './AdminLayout';

export function AdminOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [{ data: ord }, { data: ret }] = await Promise.all([
      supabase
        .from('orders')
        .select('id, order_number, total_amount, order_status, created_at, payments ( status, razorpay_payment_id ), shipments ( id, status, tracking_id, provider_name )')
        .order('created_at', { ascending: false }),
      supabase
        .from('return_requests')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);
    setOrders(ord ?? []);
    setReturns(ret ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const reviewReturn = async (id: string, status: 'approved' | 'rejected' | 'refunded') => {
    const note = window.prompt(`Admin note for ${status}:`, '') ?? '';
    await supabase.functions.invoke('admin-actions', {
      body: {
        action: 'review_return_request',
        targetId: id,
        status,
        refundStatus: status === 'refunded' ? 'processed' : status === 'approved' ? 'pending' : 'none',
        reason: note,
      },
    });
    load();
  };

  return (
    <AdminLayout>
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Orders & Return Requests</h1>

      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading orders...</p>
      ) : (
        <div className="mt-6 space-y-8">
          <section>
            <h2 className="font-display text-xl font-semibold text-[#252525]">Recent Orders ({orders.length})</h2>
            <div className="mt-3 space-y-3">
              {orders.map((o) => (
                <div key={o.id} className="rounded-2xl border border-neutral-200 bg-white p-4 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold text-[#252525]">{o.order_number}</span>
                    <span className="font-bold text-[#722631]">{formatINR(Number(o.total_amount))}</span>
                  </div>
                  <p className="mt-1 text-xs text-neutral-600">
                    Order: {o.order_status} • Payment: {o.payments?.[0]?.status ?? 'pending'} • Shipments:{' '}
                    {(o.shipments ?? []).map((s: any) => s.status).join(', ') || 'none'}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold text-[#252525]">Return Requests ({returns.length})</h2>
            <div className="mt-3 space-y-3">
              {returns.map((r) => (
                <div key={r.id} className="rounded-2xl border border-neutral-200 bg-white p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#252525]">{r.claim_category}</span>
                      <span className="ml-2 rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-xs text-[#722631] border border-[#B38738]/30">
                        {r.status} / refund: {r.refund_status}
                      </span>
                      <p className="mt-1 text-xs text-neutral-600">{r.reason}</p>
                    </div>
                    <div className="flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => reviewReturn(r.id, 'approved')}
                        className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewReturn(r.id, 'refunded')}
                        className="rounded-full bg-[#722631] px-3 py-1 font-medium text-white"
                      >
                        Mark Refunded
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewReturn(r.id, 'rejected')}
                        className="rounded-full bg-red-50 px-3 py-1 font-medium text-red-700"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </AdminLayout>
  );
}
