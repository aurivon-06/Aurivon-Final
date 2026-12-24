import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { AdminLayout } from './AdminLayout';

export function AdminActivityPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data }) => {
        setLogs(data ?? []);
        setLoading(false);
      });
  }, []);

  return (
    <AdminLayout>
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Admin Activity Log</h1>
      {loading ? (
        <p className="mt-6 text-sm text-neutral-500">Loading audit logs...</p>
      ) : logs.length === 0 ? (
        <p className="mt-6 text-sm text-neutral-500">No admin actions recorded yet.</p>
      ) : (
        <div className="mt-6 space-y-3">
          {logs.map((log) => (
            <div key={log.id} className="rounded-2xl border border-neutral-200 bg-white p-4 text-xs">
              <div className="flex flex-wrap justify-between gap-2 font-medium text-[#252525]">
                <span>
                  {log.action} • {log.target_type} ({log.target_id})
                </span>
                <span className="text-neutral-500">{new Date(log.created_at).toLocaleString('en-IN')}</span>
              </div>
              {log.reason && <p className="mt-1 text-neutral-600">Reason: {log.reason}</p>}
              <p className="mt-1 text-neutral-400">
                Actor: {log.actor_id} ({log.actor_role})
              </p>
            </div>
          ))}
        </div>
      )}
    </AdminLayout>
  );
}
