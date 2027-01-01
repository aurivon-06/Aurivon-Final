import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { buildOAuthCallbackUrl } from '../../lib/authRedirect';
import { useAuth } from '../../contexts/AuthContext';
import { SeoHead } from '../../components/SeoHead';
import { GoogleAuthButton } from '../../components/GoogleAuthButton';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authLoading && profile && ['ADMIN', 'SUPER_ADMIN'].includes(profile.role)) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [authLoading, profile, navigate]);

  const handleGoogleAdminLogin = async () => {
    setError('');
    if (!isSupabaseConfigured) {
      setError('Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to enable Google Sign-In.');
      return;
    }
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: buildOAuthCallbackUrl(window.location.origin, '/admin/dashboard', 'admin'),
        queryParams: { prompt: 'select_account' },
      },
    });
    if (err) setError(err.message);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) throw err;
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', data.user!.id).maybeSingle();
      if (!prof || !['ADMIN', 'SUPER_ADMIN'].includes(prof.role)) {
        await supabase.auth.signOut();
        throw new Error('This account does not have AURIVON Admin permissions.');
      }
      navigate('/admin/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin login failed.');
    } finally {
      setLoading(false);
    }
  };

  const nonAdminSignedIn = Boolean(
    user && !authLoading && isSupabaseConfigured && (!profile || !['ADMIN', 'SUPER_ADMIN'].includes(profile.role))
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] px-4 py-16">
      <SeoHead title="Admin Login | AURIVON" description="AURIVON Admin sign in." canonicalPath="/admin/login" noindex />
      <div className="mx-auto max-w-sm rounded-3xl border border-[#B38738]/30 bg-white p-7 shadow-sm">
        <Link to="/" className="font-display block text-center text-3xl font-bold tracking-wider text-[#722631]">
          AURIVON
        </Link>
        <p className="mt-1 text-center text-xs font-medium text-[#B38738]">Authorised Admin Sign In</p>

        {nonAdminSignedIn ? (
          <div className="mt-6 space-y-4 text-center">
            <p className="text-sm text-neutral-700">
              Signed in as <strong>{user?.email}</strong>, which does not currently have Admin privileges.
            </p>
            <button
              type="button"
              onClick={signOut}
              className="w-full rounded-full border border-neutral-300 py-2.5 text-sm font-medium text-[#252525] hover:bg-[#FAF8F5]"
            >
              Sign Out & Switch Account
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
              <input
                type="email"
                required
                placeholder="Admin Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              {error && <p className="text-xs text-red-600">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white hover:bg-[#581C25] disabled:opacity-50"
              >
                {loading ? 'Verifying...' : 'Sign In to Admin Panel'}
              </button>
            </form>

            <div className="my-4 flex items-center gap-3 text-xs text-neutral-400">
              <div className="h-px flex-1 bg-neutral-200" />
              <span>or</span>
              <div className="h-px flex-1 bg-neutral-200" />
            </div>

            <GoogleAuthButton onClick={handleGoogleAdminLogin} label="Continue with Google" />
            <p className="mt-3 text-center text-[11px] text-neutral-500">
              Only pre-authorised AURIVON Admin accounts can access the dashboard.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
