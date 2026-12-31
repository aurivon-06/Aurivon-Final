import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { sanitizeRedirectPath } from '../../lib/authRedirect';
import { useAuth } from '../../contexts/AuthContext';

export function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const exchangedRef = useRef(false);

  const [status, setStatus] = useState<'processing' | 'error' | 'admin_blocked' | 'admin_denied'>('processing');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (exchangedRef.current) return;
    exchangedRef.current = true;

    (async () => {
      if (!isSupabaseConfigured) {
        setStatus('error');
        setErrorMessage('Supabase credentials are not configured in frontend/.env.');
        return;
      }

      const oauthError = searchParams.get('error_description') || searchParams.get('error');
      if (oauthError) {
        setStatus('error');
        setErrorMessage(oauthError);
        return;
      }

      // Wait for Supabase's built-in detectSessionInUrl initialization first so we never double-exchange a PKCE code
      let { data: { session }, error: sessionErr } = await supabase.auth.getSession();

      if (!session?.user && !sessionErr) {
        const code = searchParams.get('code');
        if (code) {
          const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeErr) {
            setStatus('error');
            setErrorMessage(exchangeErr.message);
            return;
          }
          const refreshed = await supabase.auth.getSession();
          session = refreshed.data.session;
          sessionErr = refreshed.error;
        }
      }

      if (sessionErr || !session?.user) {
        setStatus('error');
        setErrorMessage(sessionErr?.message || 'Unable to verify your sign-in session.');
        return;
      }

      await refreshProfile();
      const { data: profile, error: profileErr } = await supabase
        .from('profiles')
        .select('id, role')
        .eq('id', session.user.id)
        .maybeSingle();

      if (profileErr) {
        setStatus('error');
        setErrorMessage(profileErr.message || 'Unable to load your account profile.');
        return;
      }

      const portalParam = searchParams.get('portal');
      const portal =
        portalParam === 'jeweller' ? 'jeweller' : portalParam === 'admin' ? 'admin' : 'customer';
      const defaultPath =
        portal === 'jeweller' ? '/jeweller/register' : portal === 'admin' ? '/admin/dashboard' : '/';
      const safeNext = sanitizeRedirectPath(searchParams.get('next'), defaultPath);

      if (portal === 'admin') {
        // Google OAuth only verifies identity; never auto-grant ADMIN or SUPER_ADMIN
        if (profile?.role === 'ADMIN' || profile?.role === 'SUPER_ADMIN') {
          navigate(safeNext.startsWith('/admin') ? safeNext : '/admin/dashboard', { replace: true });
          return;
        }
        setStatus('admin_denied');
        return;
      }

      if (portal === 'jeweller') {
        if (profile?.role === 'ADMIN' || profile?.role === 'SUPER_ADMIN') {
          setStatus('admin_blocked');
          return;
        }
        if (profile?.role === 'JEWELLER') {
          const { data: shop, error: shopErr } = await supabase
            .from('jeweller_profiles')
            .select('id')
            .eq('user_id', session.user.id)
            .maybeSingle();
          if (shopErr) {
            setErrorMessage(shopErr.message);
            setStatus('error');
            return;
          }
          navigate(shop ? '/jeweller/dashboard' : '/jeweller/register', { replace: true });
          return;
        }
        // Do NOT silently upgrade CUSTOMER to JEWELLER; send to explicit confirmation step
        navigate('/jeweller/register?confirm_upgrade=1', { replace: true });
        return;
      }

      // Normal login: route registered JEWELLER accounts to the Jeweller Portal unless returning to checkout/orders
      if (profile?.role === 'JEWELLER' && safeNext === '/') {
        const { data: shop } = await supabase
          .from('jeweller_profiles')
          .select('id')
          .eq('user_id', session.user.id)
          .maybeSingle();
        navigate(shop ? '/jeweller/dashboard' : '/jeweller/register', { replace: true });
        return;
      }

      navigate(safeNext, { replace: true });
    })();
  }, [searchParams, navigate, refreshProfile]);

  if (status === 'admin_denied') {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="rounded-3xl border border-red-200 bg-white p-7">
          <h1 className="font-display text-2xl font-semibold text-[#722631]">Admin Access Restricted</h1>
          <p className="mt-2 text-sm text-neutral-600">
            This Google account does not have AURIVON Admin permissions. Admin privileges are only assigned through controlled database authorisation.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/admin/login" className="rounded-full bg-[#722631] px-5 py-2.5 text-sm text-white">
              Back to Admin Login
            </Link>
            <Link to="/" className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm text-[#252525]">
              Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (status === 'admin_blocked') {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="rounded-3xl border border-[#B38738]/30 bg-white p-7">
          <h1 className="font-display text-2xl font-semibold text-[#722631]">Admin Account Protected</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Admin and Super Admin accounts cannot be converted or downgraded through Jeweller registration.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/admin/dashboard" className="rounded-full bg-[#722631] px-5 py-2.5 text-sm text-white">
              Go to Admin Panel
            </Link>
            <Link to="/" className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm text-[#252525]">
              Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="rounded-3xl border border-red-200 bg-white p-7">
          <h1 className="font-display text-2xl font-semibold text-[#722631]">Sign-In Failed</h1>
          <p className="mt-2 text-sm text-neutral-600">{errorMessage}</p>
          <Link to="/account" className="mt-6 inline-block rounded-full bg-[#722631] px-6 py-2.5 text-sm text-white">
            Back to Sign In
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 text-sm text-neutral-600">
      Completing secure sign-in...
    </main>
  );
}
