import { useCallback, useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import { availabilityBadge } from '../../lib/format';
import { JewellerLayout } from './JewellerLayout';

export function JewellerInventoryPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(Boolean(user));

  const loadData = useCallback(async () => {
    if (!user) return;
    const { data: shop } = await supabase
      .from('jeweller_profiles')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (shop) {
      const [{ data: prods }, { data: moves }] = await Promise.all([
        supabase
          .from('products')
          .select('id, name, primary_image, quantity, availability_status')
          .eq('seller_id', shop.id)
          .order('quantity', { ascending: true }),
        supabase
          .from('inventory_movements')
          .select('id, change_amount, previous_quantity, new_quantity, movement_type, note, created_at, products ( name )')
          .eq('seller_id', shop.id)
          .order('created_at', { ascending: false })
          .limit(15),
      ]);
      setProducts(prods ?? []);
      setMovements(moves ?? []);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [user, loadData]);

  const adjustStock = async (
    productId: string,
    delta: number,
    type: 'restock' | 'manual_adjust' | 'sold_offline',
    note: string
  ) => {
    setError('');
    const { error: rpcErr } = await supabase.rpc('adjust_product_stock', {
      p_product_id: productId,
      p_change_amount: delta,
      p_movement_type: type,
      p_note: note,
    });
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }
    loadData();
  };

  const filtered =
    statusFilter === 'all' ? products : products.filter((p) => p.availability_status === statusFilter);

  return (
    <JewellerLayout>
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Inventory</h1>
      <p className="mt-1 text-xs text-neutral-500">
        Update stock with one tap. Sold-out items stay listed as Out of Stock and are never deleted automatically.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {[
          { key: 'all', label: 'All' },
          { key: 'available', label: 'Available' },
          { key: 'low_stock', label: 'Low Stock' },
          { key: 'out_of_stock', label: 'Out of Stock' },
          { key: 'temporarily_unavailable', label: 'Temporarily Unavailable' },
          { key: 'archived', label: 'Archived' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium border ${
              statusFilter === tab.key
                ? 'border-[#722631] bg-[#722631] text-white'
                : 'border-neutral-200 bg-white text-[#252525]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}

      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading inventory...</p>
      ) : (
        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            {filtered.map((p) => {
              const badge = availabilityBadge(p.availability_status, p.quantity);
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5"
                >
                  <img src={p.primary_image} alt={p.name} className="h-14 w-14 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#252525]">{p.name}</p>
                    <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={p.quantity <= 0}
                      onClick={() => adjustStock(p.id, -1, 'sold_offline', 'Marked 1 sold in shop')}
                      className="rounded-full border border-neutral-200 p-1.5 hover:bg-neutral-50 disabled:opacity-40"
                      title="Mark 1 sold"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-8 text-center text-sm font-bold text-[#252525]">{p.quantity}</span>
                    <button
                      type="button"
                      onClick={() => adjustStock(p.id, 1, 'restock', 'Added 1 unit')}
                      className="rounded-full border border-neutral-200 p-1.5 hover:bg-neutral-50"
                      title="Add 1 stock"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustStock(p.id, 5, 'restock', 'Quick restock +5')}
                      className="rounded-full bg-[#FAF8F5] px-2.5 py-1 text-xs font-medium text-[#722631] border border-[#B38738]/30"
                    >
                      +5
                    </button>
                    {p.quantity > 0 && (
                      <button
                        type="button"
                        onClick={() => adjustStock(p.id, -p.quantity, 'sold_offline', 'Marked completely sold out')}
                        className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700"
                      >
                        Sold Out
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="font-display text-xl font-semibold text-[#252525]">Stock Movement History</h2>
              <div className="mt-3 divide-y divide-neutral-100">
                {movements.length === 0 ? (
                  <p className="text-sm text-neutral-500">No stock history recorded yet.</p>
                ) : (
                  movements.map((m) => (
                    <div key={m.id} className="py-2.5 text-xs">
                      <div className="flex justify-between font-medium text-[#252525]">
                        <span>{m.products?.name}</span>
                        <span className={m.change_amount >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                          {m.change_amount >= 0 ? `+${m.change_amount}` : m.change_amount} ({m.previous_quantity} → {m.new_quantity})
                        </span>
                      </div>
                      <p className="text-neutral-500">
                        {m.movement_type} {m.note ? `• ${m.note}` : ''} • {new Date(m.created_at).toLocaleString('en-IN')}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </JewellerLayout>
  );
}
