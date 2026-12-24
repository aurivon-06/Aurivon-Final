import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { extractFunctionError } from '../../lib/extractFunctionError';
import { AdminLayout } from './AdminLayout';

export function AdminJewellersPage() {
  const [jewellers, setJewellers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('jeweller_profiles')
      .select('*, jeweller_private_contacts ( phone, email, full_address )')
      .order('created_at', { ascending: false });
    setJewellers(data ?? []);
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

  const updateStatus = async (
    id: string,
    status: 'approved' | 'rejected' | 'more_info_required' | 'suspended'
  ) => {
    setError('');
    const reason =
      status === 'approved'
        ? 'Approved by admin'
        : window.prompt(`Enter reason for setting status to ${status}:`, '') ?? '';

    const { data, error: fnErr } = await supabase.functions.invoke('admin-actions', {
      body: { action: 'update_jeweller_status', targetId: id, status, reason },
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
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Jeweller Management</h1>
      {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}

      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading jewellers...</p>
      ) : (
        <div className="mt-6 space-y-4">
          {jewellers.map((j) => {
            const priv = j.jeweller_private_contacts;
            return (
              <div key={j.id} className="rounded-2xl border border-neutral-200 bg-white p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <img src={j.profile_image} alt={j.shop_name} className="h-14 w-14 rounded-full object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-[#252525]">{j.shop_name}</h2>
                      <span className="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-medium text-[#722631] border border-[#B38738]/30">
                        {j.verification_status}
                      </span>
                      <span className="text-xs text-neutral-500">{j.business_type}</span>
                    </div>
                    <p className="text-xs text-neutral-600">
                      {j.locality}, {j.city} — {j.pincode}
                    </p>
                    {priv && (
                      <p className="mt-1 text-xs text-neutral-500">
                        Private Contact: {priv.phone} {priv.email ? `• ${priv.email}` : ''}{' '}
                        {priv.full_address ? `• ${priv.full_address}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    {j.verification_status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => updateStatus(j.id, 'approved')}
                        className="rounded-full bg-emerald-600 px-3.5 py-1.5 font-medium text-white"
                      >
                        Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateStatus(j.id, 'more_info_required')}
                      className="rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 font-medium text-amber-800"
                    >
                      Request Docs
                    </button>
                    {j.verification_status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => updateStatus(j.id, 'rejected')}
                        className="rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 font-medium text-red-700"
                      >
                        Reject
                      </button>
                    )}
                    {j.verification_status === 'approved' ? (
                      <button
                        type="button"
                        onClick={() => updateStatus(j.id, 'suspended')}
                        className="rounded-full border border-neutral-300 px-3.5 py-1.5 font-medium text-neutral-700"
                      >
                        Suspend
                      </button>
                    ) : j.verification_status === 'suspended' ? (
                      <button
                        type="button"
                        onClick={() => updateStatus(j.id, 'approved')}
                        className="rounded-full bg-[#722631] px-3.5 py-1.5 font-medium text-white"
                      >
                        Reactivate
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminLayout>
  );
}
