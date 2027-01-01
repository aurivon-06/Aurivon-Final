import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, RotateCcw, Truck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { formatINR } from '../../lib/format';
import { SeoHead } from '../../components/SeoHead';

export function OrdersPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(Boolean(user && isSupabaseConfigured));
  const [loadError, setLoadError] = useState('');

  const [returnItem, setReturnItem] = useState<any | null>(null);
  const [claimCategory, setClaimCategory] = useState('change_of_mind');
  const [reason, setReason] = useState('');
  const [conditionDetails, setConditionDetails] = useState('');
  const [returnErr, setReturnErr] = useState('');
  const [returnMsg, setReturnMsg] = useState('');

  const loadOrders = useCallback(async () => {
    if (!user || !isSupabaseConfigured) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('orders')
      .select(`
        id, order_number, subtotal, delivery_total, total_amount, order_status, created_at,
        payments ( status, razorpay_payment_id ),
        order_items ( id, seller_id, product_name, product_image, unit_price, quantity, line_total, fulfilment_type ),
        shipments ( id, seller_id, fulfilment_type, provider_name, tracking_id, tracking_url, status, delivered_at ),
        return_requests ( id, order_item_id, claim_category, status, refund_status, return_deadline_at )
      `)
      .eq('customer_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      setLoadError(error.message || 'Unable to load your orders right now.');
      setOrders([]);
    } else {
      setOrders(data ?? []);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadOrders();
    });
    return () => {
      cancelled = true;
    };
  }, [user, loadOrders]);

  const handleReturnSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!returnItem) return;
    setReturnErr('');
    setReturnMsg('');

    const { error } = await supabase.rpc('submit_return_request', {
      p_order_item_id: returnItem.id,
      p_claim_category: claimCategory,
      p_reason: reason.trim(),
      p_condition_details: conditionDetails.trim(),
    });

    if (error) {
      setReturnErr(error.message);
      return;
    }
    setReturnMsg('Return / complaint request submitted for admin review.');
    setReturnItem(null);
    setReason('');
    setConditionDetails('');
    loadOrders();
  };

  if (!user) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <SeoHead title="My Orders | AURIVON" description="Track your AURIVON orders." canonicalPath="/orders" noindex />
        <h1 className="font-display text-2xl font-semibold">Sign in to view your orders</h1>
        <Link to="/account?redirect=/orders" className="mt-4 inline-block rounded-full bg-[#722631] px-6 py-2.5 text-sm text-white">
          Sign In
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <SeoHead title="My Orders | AURIVON" description="Track your AURIVON orders." canonicalPath="/orders" noindex />
      <h1 className="font-display text-3xl font-semibold text-[#252525]">My Orders</h1>
      <p className="mt-1 text-xs text-neutral-500">
        3-hour change-of-mind return window applies from confirmed delivery. Defective, damaged, or wrong items remain eligible for statutory remedies.
      </p>

      {returnMsg && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{returnMsg}</p>}

      {loading ? (
        <p className="mt-8 text-sm text-neutral-500">Loading orders...</p>
      ) : loadError ? (
        <div className="mt-8 rounded-2xl border border-red-200 bg-white p-6 text-center">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="mt-4 rounded-full bg-[#722631] px-5 py-2 text-xs font-medium text-white"
          >
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center text-sm text-neutral-600">
          You have not placed any orders yet.
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => (
            <div key={order.id} className="rounded-2xl border border-neutral-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
                <div>
                  <p className="font-medium text-[#252525]">Order {order.order_number}</p>
                  <p className="text-xs text-neutral-500">
                    {new Date(order.created_at).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-full bg-[#FAF8F5] px-3 py-1 font-medium text-[#252525] border border-neutral-200">
                    Order: {order.order_status}
                  </span>
                  <span className="rounded-full bg-[#FAF8F5] px-3 py-1 font-medium text-[#722631] border border-[#B38738]/30">
                    Payment: {order.payments?.[0]?.status ?? 'pending'}
                  </span>
                  <span className="text-sm font-bold text-[#722631]">{formatINR(Number(order.total_amount))}</span>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {(order.order_items ?? []).map((item: any) => {
                  const shipment = (order.shipments ?? []).find((s: any) => s.seller_id === item.seller_id);
                  const existingReturn = (order.return_requests ?? []).find((r: any) => r.order_item_id === item.id);
                  const deliveredAt = shipment?.delivered_at ? new Date(shipment.delivered_at) : null;
                  const deadline = deliveredAt ? new Date(deliveredAt.getTime() + 3 * 60 * 60 * 1000) : null;

                  return (
                    <div key={item.id} className="flex flex-wrap items-center gap-4 rounded-xl bg-[#FAF8F5] p-3">
                      <img src={item.product_image} alt={item.product_name} className="h-16 w-16 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm text-[#252525]">{item.product_name}</p>
                        <p className="text-xs text-neutral-500">
                          Qty {item.quantity} × {formatINR(Number(item.unit_price))}
                        </p>
                        {shipment && (
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-600">
                            <Truck className="h-3.5 w-3.5 text-[#B38738]" />
                            Shipment: {shipment.status}
                            {shipment.tracking_id ? ` • Tracking #${shipment.tracking_id}` : ''}
                          </p>
                        )}
                        {deadline && (
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#722631]">
                            <Clock className="h-3 w-3" />
                            3-hr return deadline: {deadline.toLocaleString('en-IN')}
                          </p>
                        )}
                      </div>

                      {existingReturn ? (
                        <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-[#722631] border border-[#B38738]/40">
                          Return: {existingReturn.status} ({existingReturn.refund_status})
                        </span>
                      ) : deliveredAt ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReturnItem(item);
                            setReturnErr('');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#722631] px-3.5 py-1.5 text-xs font-medium text-[#722631] hover:bg-[#722631]/5"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Request Return / Issue
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Return Modal */}
      {returnItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleReturnSubmit} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="font-display text-2xl font-semibold text-[#252525]">Return or Issue Request</h2>
            <p className="mt-1 text-xs text-neutral-500">{returnItem.product_name}</p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-neutral-600">Request Category</label>
                <select
                  value={claimCategory}
                  onChange={(e) => setClaimCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                >
                  <option value="change_of_mind">Change of Mind (within 3 hours of delivery)</option>
                  <option value="defective">Defective Product (Statutory Remedy)</option>
                  <option value="damaged">Damaged in Transit (Statutory Remedy)</option>
                  <option value="incorrect">Wrong Item Delivered (Statutory Remedy)</option>
                  <option value="misrepresented">Not as Described (Statutory Remedy)</option>
                  <option value="late_delivery">Severely Late Delivery (Statutory Remedy)</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-neutral-600">Reason</label>
                <textarea
                  required
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Describe why you are returning or reporting this item..."
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-neutral-600">Product Condition Details</label>
                <input
                  type="text"
                  value={conditionDetails}
                  onChange={(e) => setConditionDetails(e.target.value)}
                  placeholder="e.g. Unworn, original packaging intact"
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {returnErr && <p className="mt-3 text-xs text-red-600">{returnErr}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturnItem(null)}
                className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#722631] px-5 py-2 text-xs font-medium text-white"
              >
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
