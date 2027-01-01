import { FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { buildOAuthCallbackUrl, sanitizeRedirectPath } from '../../lib/authRedirect';
import { GoogleAuthButton } from '../../components/GoogleAuthButton';
import { SeoHead } from '../../components/SeoHead';

export function AccountPage() {
  const { user, profile, profileStatus, profileError, loading: authLoading, refreshProfile, signOut } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const redirect = sanitizeRedirectPath(searchParams.get('redirect'), '/');

  const handleGoogleSignIn = async () => {
    if (oauthLoading) return;
    setError('');
    if (!isSupabaseConfigured) {
      setError('Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to enable Google Sign-In.');
      return;
    }
    setOauthLoading(true);
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: buildOAuthCallbackUrl(window.location.origin, redirect, 'customer'),
        queryParams: { prompt: 'select_account' },
      },
    });
    if (err) {
      setError(err.message);
      setOauthLoading(false);
    }
  };

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        if (data.user && redirect === '/') {
          const { data: prof } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', data.user.id)
            .maybeSingle();
          if (prof?.role === 'JEWELLER') {
            const { data: shop } = await supabase
              .from('jeweller_profiles')
              .select('id')
              .eq('user_id', data.user.id)
              .maybeSingle();
            navigate(shop ? '/jeweller/dashboard' : '/jeweller/register');
            return;
          }
        }
        navigate(redirect);
      } else {
        const { error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName, role: 'CUSTOMER' } },
        });
        if (err) throw err;
        setMessage('Account created! Please check your email if verification is enabled, or sign in.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <main className="flex min-h-[50vh] items-center justify-center px-4 text-sm text-neutral-500">
        Checking your account session...
      </main>
    );
  }

  if (user) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <SeoHead title="My Account | AURIVON" description="Manage your AURIVON account." canonicalPath="/account" noindex />
        <div className="rounded-3xl border border-[#B38738]/25 bg-white p-6 sm:p-8">
          <h1 className="font-display text-3xl font-semibold text-[#252525]">My Account</h1>
          <div className="mt-4 space-y-2 text-sm text-neutral-700">
            <p><span className="font-medium">Name:</span> {profile?.full_name || 'Customer'}</p>
            <p><span className="font-medium">Email:</span> {user.email}</p>
            <p>
              <span className="font-medium">Role:</span>{' '}
              {profile?.role ?? (profileStatus === 'error' ? 'Unavailable' : 'Profile pending')}
            </p>
          </div>
          {(profileStatus === 'missing' || profileStatus === 'error') && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <p>
                {profileStatus === 'error'
                  ? `Could not load your profile: ${profileError || 'Unknown error'}`
                  : 'Your account profile has not been provisioned yet.'}
              </p>
              <button
                type="button"
                onClick={() => void refreshProfile()}
                className="mt-2 font-medium text-[#722631] underline"
              >
                Retry loading profile
              </button>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2.5">
            {profile?.role === 'JEWELLER' && (
              <button
                type="button"
                onClick={() => navigate('/jeweller/dashboard')}
                className="rounded-full bg-[#B38738] px-5 py-2.5 text-sm font-medium text-white"
              >
                Jeweller Portal
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="rounded-full bg-[#722631] px-5 py-2.5 text-sm font-medium text-white"
            >
              My Orders
            </button>
            <button
              type="button"
              onClick={() => navigate('/wishlist')}
              className="rounded-full border border-[#B38738] px-5 py-2.5 text-sm font-medium text-[#722631]"
            >
              My Wishlist
            </button>
            <button
              type="button"
              onClick={signOut}
              className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm font-medium text-[#252525]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <SeoHead title="Sign In | AURIVON" description="Sign in to your AURIVON account." canonicalPath="/account" noindex />
      <div className="rounded-3xl border border-[#B38738]/25 bg-white p-7">
        <h1 className="font-display text-3xl font-semibold text-[#252525]">
          {mode === 'login' ? 'Welcome Back' : 'Create Customer Account'}
        </h1>
        <p className="mt-1 text-xs text-neutral-500">Shop local jewellery with AURIVON buyer protection.</p>

        <form onSubmit={handleAuth} className="mt-6 space-y-3.5">
          {mode === 'register' && (
            <input
              type="text"
              required
              placeholder="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
            />
          )}
          <input
            type="email"
            required
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
          />

          {error && <p className="text-xs text-red-600">{error}</p>}
          {message && <p className="text-xs text-emerald-700">{message}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white hover:bg-[#581C25] disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="my-4 flex items-center gap-3 text-xs text-neutral-400">
          <div className="h-px flex-1 bg-neutral-200" />
          <span>or</span>
          <div className="h-px flex-1 bg-neutral-200" />
        </div>

        <GoogleAuthButton
          onClick={handleGoogleSignIn}
          disabled={oauthLoading}
          label={oauthLoading ? 'Redirecting to Google...' : 'Continue with Google'}
        />

        <button
          type="button"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          className="mt-4 w-full text-center text-xs font-medium text-[#722631] hover:underline"
        >
          {mode === 'login' ? "New to AURIVON? Create an account" : 'Already have an account? Sign in'}
        </button>
      </div>
    </main>
  );
}
