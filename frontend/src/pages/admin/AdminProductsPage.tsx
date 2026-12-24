import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { extractFunctionError } from '../../lib/extractFunctionError';
import { formatINR } from '../../lib/format';
import { AdminLayout } from './AdminLayout';

export function AdminProductsPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('products')
      .select('id, name, price, quantity, primary_image, availability_status, moderation_status, jeweller_profiles ( shop_name, locality )')
      .order('created_at', { ascending: false });
    setProducts(data ?? []);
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

  const moderate = async (id: string, status: 'approved' | 'rejected' | 'disabled') => {
    setError('');
    const reason = status === 'approved' ? 'Approved' : window.prompt(`Reason for ${status}:`, '') ?? '';
    const { data, error: fnErr } = await supabase.functions.invoke('admin-actions', {
      body: { action: 'update_product_moderation', targetId: id, status, reason },
    });
    if (fnErr || data?.error) {
      const msg = data?.error ?? (await extractFunctionError(fnErr, 'Action failed'));
      setError(msg);
      return;
    }
    load();
  };

  return (
    <AdminLayout>
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Product Management</h1>
      {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}

      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading products...</p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <div key={p.id} className="rounded-2xl border border-neutral-200 bg-white p-4">
              <div className="flex gap-3">
                <img src={p.primary_image} alt={p.name} className="h-16 w-16 rounded-xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-sm text-[#252525]">{p.name}</p>
                  <p className="text-xs text-neutral-500">
                    Seller: {p.jeweller_profiles?.shop_name} ({p.jeweller_profiles?.locality})
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#722631]">
                    {formatINR(Number(p.price))} • Qty {p.quantity} • {p.moderation_status}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => moderate(p.id, 'approved')}
                  className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-700"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => moderate(p.id, 'rejected')}
                  className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-800"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => moderate(p.id, 'disabled')}
                  className="ml-auto rounded-full bg-red-50 px-3 py-1 font-medium text-red-700"
                >
                  Disable
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminLayout>
  );
}
