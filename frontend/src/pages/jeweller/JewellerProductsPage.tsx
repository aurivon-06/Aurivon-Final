import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Edit, PlusCircle, Search } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import { availabilityBadge, formatINR } from '../../lib/format';
import { JewellerLayout } from './JewellerLayout';

export function JewellerProductsPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(Boolean(user));

  const loadProducts = useCallback(async () => {
    if (!user) return;
    const { data: shop } = await supabase
      .from('jeweller_profiles')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (shop) {
      const { data } = await supabase
        .from('products')
        .select('id, name, price, quantity, primary_image, availability_status, categories ( name )')
        .eq('seller_id', shop.id)
        .order('created_at', { ascending: false });
      setProducts(data ?? []);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadProducts();
    });
    return () => {
      cancelled = true;
    };
  }, [user, loadProducts]);

  const toggleStatus = async (prod: any, nextStatus: 'temporarily_unavailable' | 'archived' | 'available') => {
    const resolvedStatus =
      nextStatus === 'available'
        ? prod.quantity === 0
          ? 'out_of_stock'
          : prod.quantity <= 3
          ? 'low_stock'
          : 'available'
        : nextStatus;

    await supabase.from('products').update({ availability_status: resolvedStatus }).eq('id', prod.id);
    loadProducts();
  };

  const quickPriceUpdate = async (prod: any) => {
    const next = window.prompt(`Update selling price (₹) for ${prod.name}`, String(prod.price));
    if (!next) return;
    const num = Number(next);
    if (!Number.isFinite(num) || num <= 0) return;
    await supabase.from('products').update({ price: num }).eq('id', prod.id);
    loadProducts();
  };

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase().trim())
  );

  return (
    <JewellerLayout>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold text-[#252525]">My Products</h1>
        <Link
          to="/jeweller/products/add"
          className="inline-flex items-center gap-2 rounded-full bg-[#722631] px-4 py-2 text-sm font-medium text-white"
        >
          <PlusCircle className="h-4 w-4" />
          Add Product
        </Link>
      </div>

      <div className="relative mt-4 max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your products..."
          className="w-full rounded-full border border-neutral-200 bg-white py-2 pr-4 pl-10 text-sm focus:border-[#B38738] focus:outline-none"
        />
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading products...</p>
      ) : filtered.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center text-sm text-neutral-600">
          No products found. Tap "Add Product" to upload your first jewellery photograph!
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => {
            const badge = availabilityBadge(p.availability_status, p.quantity);
            return (
              <div key={p.id} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="flex gap-3.5">
                  <img
                    src={p.primary_image}
                    alt={p.name}
                    className="h-20 w-20 shrink-0 rounded-xl object-cover bg-[#FAF8F5]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium text-[#252525]">{p.name}</p>
                    <p className="text-xs text-neutral-500">{p.categories?.name}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => quickPriceUpdate(p)}
                        className="text-sm font-bold text-[#722631] hover:underline"
                        title="Tap to update price"
                      >
                        {formatINR(Number(p.price))}
                      </button>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                        {badge.label} ({p.quantity})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-100 pt-3 text-xs">
                  <Link
                    to={`/jeweller/products/${p.id}/edit`}
                    className="inline-flex items-center gap-1 rounded-full border border-neutral-200 px-3 py-1 font-medium text-[#252525] hover:bg-[#FAF8F5]"
                  >
                    <Edit className="h-3 w-3" /> Edit
                  </Link>
                  <Link
                    to={`/jeweller/products/add?reuse=${p.id}`}
                    className="inline-flex items-center gap-1 rounded-full border border-[#B38738]/40 px-3 py-1 font-medium text-[#B38738] hover:bg-[#FAF8F5]"
                  >
                    <Copy className="h-3 w-3" /> New Arrival
                  </Link>
                  {p.availability_status === 'temporarily_unavailable' || p.availability_status === 'archived' ? (
                    <button
                      type="button"
                      onClick={() => toggleStatus(p, 'available')}
                      className="ml-auto rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-700"
                    >
                      Activate
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => toggleStatus(p, 'temporarily_unavailable')}
                        className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-800"
                      >
                        Pause
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus(p, 'archived')}
                        className="ml-auto rounded-full bg-neutral-100 px-3 py-1 font-medium text-neutral-600"
                      >
                        Archive
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </JewellerLayout>
  );
}
