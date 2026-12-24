import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { AdminLayout } from './AdminLayout';

export function AdminDashboardPage() {
  const [metrics, setMetrics] = useState({
    totalJewellers: 0,
    approvedJewellers: 0,
    pendingJewellers: 0,
    totalProducts: 0,
    activeProducts: 0,
    totalOrders: 0,
    paymentSummary: {} as Record<string, number>,
    deliverySummary: {} as Record<string, number>,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [{ data: j }, { data: p }, { data: o }, { data: pay }, { data: ship }] = await Promise.all([
        supabase.from('jeweller_profiles').select('verification_status'),
        supabase.from('products').select('availability_status, moderation_status'),
        supabase.from('orders').select('id'),
        supabase.from('payments').select('status'),
        supabase.from('shipments').select('status'),
      ]);

      const countBy = (rows: any[], key: string) =>
        rows.reduce<Record<string, number>>((acc, r) => {
          acc[r[key]] = (acc[r[key]] ?? 0) + 1;
          return acc;
        }, {});

      setMetrics({
        totalJewellers: j?.length ?? 0,
        approvedJewellers: (j ?? []).filter((x) => x.verification_status === 'approved').length,
        pendingJewellers: (j ?? []).filter((x) => x.verification_status === 'pending').length,
        totalProducts: p?.length ?? 0,
        activeProducts: (p ?? []).filter(
          (x) => x.moderation_status === 'approved' && x.availability_status !== 'archived'
        ).length,
        totalOrders: o?.length ?? 0,
        paymentSummary: countBy(pay ?? [], 'status'),
        deliverySummary: countBy(ship ?? [], 'status'),
      });
      setLoading(false);
    })();
  }, []);

  return (
    <AdminLayout>
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Admin Dashboard</h1>

      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading marketplace overview...</p>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Total Jewellers" value={metrics.totalJewellers} />
            <StatCard label="Approved Jewellers" value={metrics.approvedJewellers} />
            <StatCard label="Pending Jewellers" value={metrics.pendingJewellers} highlight />
            <StatCard label="Total Products" value={metrics.totalProducts} />
            <StatCard label="Active Products" value={metrics.activeProducts} />
            <StatCard label="Total Orders" value={metrics.totalOrders} />
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="font-display text-xl font-semibold text-[#252525]">Payment Status Summary</h2>
              <div className="mt-3 space-y-2 text-sm">
                {Object.keys(metrics.paymentSummary).length === 0 ? (
                  <p className="text-neutral-500">No payments recorded yet.</p>
                ) : (
                  Object.entries(metrics.paymentSummary).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="capitalize text-neutral-600">{k}</span>
                      <span className="font-semibold text-[#252525]">{v}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="font-display text-xl font-semibold text-[#252525]">Delivery Status Summary</h2>
              <div className="mt-3 space-y-2 text-sm">
                {Object.keys(metrics.deliverySummary).length === 0 ? (
                  <p className="text-neutral-500">No shipments recorded yet.</p>
                ) : (
                  Object.entries(metrics.deliverySummary).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="capitalize text-neutral-600">{k.replace(/_/g, ' ')}</span>
                      <span className="font-semibold text-[#252525]">{v}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

function StatCard({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${highlight ? 'text-[#722631]' : 'text-[#252525]'}`}>{value}</p>
    </div>
  );
}
