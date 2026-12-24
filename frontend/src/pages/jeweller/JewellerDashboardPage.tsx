import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, PlusCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import { formatINR } from '../../lib/format';
import { JewellerLayout } from './JewellerLayout';

export function JewellerDashboardPage() {
  const { user } = useAuth();
  const [shop, setShop] = useState<any>(null);
  const [stats, setStats] = useState({ total: 0, available: 0, lowStock: 0, outOfStock: 0 });
  const [movements, setMovements] = useState<any[]>([]);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      const { data: shopData } = await supabase
        .from('jeweller_profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      setShop(shopData);

      if (shopData) {
        const [{ data: prods }, { data: moves }, { data: ordItems }] = await Promise.all([
          supabase
            .from('products')
            .select('id, availability_status')
            .eq('seller_id', shopData.id)
            .neq('availability_status', 'archived'),
          supabase
            .from('inventory_movements')
            .select('id, change_amount, new_quantity, movement_type, created_at, products ( name )')
            .eq('seller_id', shopData.id)
            .order('created_at', { ascending: false })
            .limit(5),
          supabase
            .from('order_items')
            .select('id, product_name, quantity, line_total, fulfilment_type, created_at')
            .eq('seller_id', shopData.id)
            .order('created_at', { ascending: false })
            .limit(5),
        ]);

        const list = prods ?? [];
        setStats({
          total: list.length,
          available: list.filter((p) => p.availability_status === 'available').length,
          lowStock: list.filter((p) => p.availability_status === 'low_stock').length,
          outOfStock: list.filter((p) => p.availability_status === 'out_of_stock').length,
        });
        setMovements(moves ?? []);
        setRecentOrders(ordItems ?? []);
      }
      setLoading(false);
    })();
  }, [user]);

  return (
    <JewellerLayout>
      {loading ? (
        <p className="text-sm text-neutral-500">Loading your shop dashboard...</p>
      ) : !shop ? (
        <div className="rounded-2xl bg-white p-6 text-center">
          <p className="text-sm text-neutral-600">Finish setting up your shop profile first.</p>
          <Link to="/jeweller/profile" className="mt-3 inline-block rounded-full bg-[#722631] px-5 py-2 text-sm text-white">
            Set Up Shop
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Status Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#B38738]/30 bg-white p-5">
            <div className="flex items-center gap-3.5">
              <img
                src={shop.profile_image}
                alt={shop.shop_name}
                className="h-14 w-14 rounded-full border border-[#B38738]/40 object-cover"
              />
              <div>
                <h1 className="font-display text-2xl font-semibold text-[#252525]">{shop.shop_name}</h1>
                <p className="flex items-center gap-1.5 text-xs text-neutral-600">
                  {shop.verification_status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Shop Approved & Live
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5" /> Status: {shop.verification_status}
                    </span>
                  )}
                  <span>• {shop.locality}, {shop.city}</span>
                </p>
              </div>
            </div>

            <Link
              to="/jeweller/products/add"
              className="inline-flex items-center gap-2 rounded-full bg-[#722631] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#581C25]"
            >
              <PlusCircle className="h-4 w-4" />
              Add Jewellery
            </Link>
          </div>

          {/* 4 Simple Summary Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-neutral-200 bg-white p-4">
              <p className="text-xs text-neutral-500">Total Products</p>
              <p className="mt-1 text-2xl font-bold text-[#252525]">{stats.total}</p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-4">
              <p className="text-xs text-neutral-500">Available</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">{stats.available}</p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-4">
              <p className="text-xs text-neutral-500">Low Stock</p>
              <p className="mt-1 text-2xl font-bold text-amber-700">{stats.lowStock}</p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-4">
              <p className="text-xs text-neutral-500">Out of Stock</p>
              <p className="mt-1 text-2xl font-bold text-red-700">{stats.outOfStock}</p>
            </div>
          </div>

          {/* Recent Orders & Recent Stock Updates */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="font-display text-xl font-semibold text-[#252525]">Recent Orders</h2>
              {recentOrders.length === 0 ? (
                <p className="mt-4 text-sm text-neutral-500">No orders yet.</p>
              ) : (
                <div className="mt-3 divide-y divide-neutral-100">
                  {recentOrders.map((ord) => (
                    <div key={ord.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-medium text-[#252525]">{ord.product_name}</p>
                        <p className="text-xs text-neutral-500">
                          Qty {ord.quantity} • {ord.fulfilment_type}
                        </p>
                      </div>
                      <span className="font-semibold text-[#722631]">{formatINR(Number(ord.line_total))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="font-display text-xl font-semibold text-[#252525]">Recent Stock Updates</h2>
              {movements.length === 0 ? (
                <p className="mt-4 text-sm text-neutral-500">No stock updates yet.</p>
              ) : (
                <div className="mt-3 divide-y divide-neutral-100">
                  {movements.map((m) => (
                    <div key={m.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-medium text-[#252525]">{m.products?.name ?? 'Product'}</p>
                        <p className="text-xs text-neutral-500">{m.movement_type}</p>
                      </div>
                      <div className="text-right">
                        <span className={`font-semibold ${m.change_amount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {m.change_amount >= 0 ? `+${m.change_amount}` : m.change_amount}
                        </span>
                        <p className="text-[11px] text-neutral-500">Now: {m.new_quantity}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </JewellerLayout>
  );
}
