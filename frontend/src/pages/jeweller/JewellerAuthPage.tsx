import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { buildOAuthCallbackUrl } from '../../lib/authRedirect';
import { findAreaByPincode } from '../../lib/geo';
import { slugify } from '../../lib/format';
import { ImageUploader, UploadedImage } from '../../components/ImageUploader';
import { GoogleAuthButton } from '../../components/GoogleAuthButton';
import { useAuth } from '../../contexts/AuthContext';
import { SeoHead } from '../../components/SeoHead';

type AuthStep = 'account' | 'confirm_upgrade' | 'admin_blocked' | 'profile_missing' | 'shop';

export function JewellerAuthPage({ mode }: { mode: 'login' | 'register' }) {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading, refreshProfile, signOut } = useAuth();

  // Login / Account credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ownerName, setOwnerName] = useState('');

  // Registration step
  const [step, setStep] = useState<AuthStep>('account');
  const [createdUserId, setCreatedUserId] = useState('');
  const [shopName, setShopName] = useState('');
  const [businessType, setBusinessType] = useState<'physical_shop' | 'online_only' | 'home_based'>('physical_shop');
  const [locality, setLocality] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [phone, setPhone] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [profileImg, setProfileImg] = useState<UploadedImage[]>([]);
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [collectionEnabled, setCollectionEnabled] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Evaluate already-authenticated JEWELLER session without synchronously setting state in effect
  useEffect(() => {
    if (authLoading || !user || !isSupabaseConfigured) return;
    if (profile?.role !== 'JEWELLER') return;

    let cancelled = false;
    supabase
      .from('jeweller_profiles')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data: shop, error: shopErr }) => {
        if (cancelled) return;
        if (shopErr) {
          setError(shopErr.message);
          return;
        }
        if (shop) {
          navigate('/jeweller/dashboard', { replace: true });
        } else {
          setCreatedUserId(user.id);
          setEmail(user.email ?? '');
          setStep('shop');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, profile, navigate]);

  const effectiveStep: AuthStep =
    profile?.role === 'ADMIN' || profile?.role === 'SUPER_ADMIN'
      ? 'admin_blocked'
      : profile?.role === 'CUSTOMER' && step === 'account'
      ? 'confirm_upgrade'
      : user && !authLoading && !profile && isSupabaseConfigured
      ? 'profile_missing'
      : step;

  const handleConfirmJewellerUpgrade = async () => {
    if (!user || !profile) return;
    if (profile.role === 'ADMIN' || profile.role === 'SUPER_ADMIN') {
      setStep('admin_blocked');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const { data: nextRole, error: rpcErr } = await supabase.rpc('enable_jeweller_role');
      if (rpcErr) throw rpcErr;
      if (nextRole === 'ADMIN' || nextRole === 'SUPER_ADMIN') {
        setStep('admin_blocked');
        return;
      }
      await refreshProfile();
      const { data: existingShop, error: shopErr } = await supabase
        .from('jeweller_profiles')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (shopErr) throw shopErr;
      if (existingShop) {
        navigate('/jeweller/profile', { replace: true });
        return;
      }
      setCreatedUserId(user.id);
      setEmail(user.email ?? '');
      setStep('shop');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable Jeweller role.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError('');
    if (!isSupabaseConfigured) {
      setError('Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env to use Google Sign-In.');
      return;
    }
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: buildOAuthCallbackUrl(window.location.origin, `/jeweller/${mode}`, 'jeweller'),
        queryParams: { prompt: 'select_account' },
      },
    });
    if (err) setError(err.message);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) throw err;
      if (data.user) {
        const { data: prof } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
        if (!prof) {
          throw new Error('Profile record not found for this account.');
        }
        if (prof.role === 'ADMIN' || prof.role === 'SUPER_ADMIN') {
          setStep('admin_blocked');
          return;
        }
        if (prof.role !== 'JEWELLER') {
          throw new Error('This account is not registered as a Jeweller.');
        }
        const { data: shop, error: shopErr } = await supabase
          .from('jeweller_profiles')
          .select('id')
          .eq('user_id', data.user.id)
          .maybeSingle();
        if (shopErr) throw shopErr;
        if (!shop) {
          setCreatedUserId(data.user.id);
          setStep('shop');
        } else {
          navigate('/jeweller/dashboard', { replace: true });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterAccount = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: ownerName, role: 'JEWELLER' } },
      });
      if (err) throw err;
      if (!data.user) throw new Error('Account creation failed.');
      if (!data.session) {
        setError('Account created! Please confirm your email, then sign in to complete your shop profile.');
        return;
      }
      const { error: roleErr } = await supabase.rpc('enable_jeweller_role');
      if (roleErr) throw roleErr;
      await refreshProfile();
      setCreatedUserId(data.user.id);
      setStep('shop');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateShop = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (profileImg.length === 0) {
      setError('Please upload your Shop Profile Picture to continue.');
      return;
    }
    setLoading(true);
    try {
      const matched = findAreaByPincode(pincode);
      const { data: shop, error: shopErr } = await supabase
        .from('jeweller_profiles')
        .insert({
          user_id: createdUserId,
          shop_name: shopName.trim(),
          slug: slugify(shopName),
          profile_image: profileImg[0].url,
          locality: locality.trim(),
          city: city.trim(),
          pincode: pincode.trim(),
          latitude: matched?.latitude ?? null,
          longitude: matched?.longitude ?? null,
          business_type: businessType,
          delivery_enabled: deliveryEnabled,
          collection_enabled: collectionEnabled,
        })
        .select('id')
        .single();

      if (shopErr || !shop) throw new Error(shopErr?.message ?? 'Unable to save shop profile.');

      await supabase.from('jeweller_private_contacts').insert({
        seller_id: shop.id,
        phone: phone.trim(),
        email,
        full_address: fullAddress.trim() || null,
      });

      navigate('/jeweller/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shop.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] px-4 py-10">
      <SeoHead
        title={mode === 'login' ? 'Jeweller Login | AURIVON' : 'Jeweller Registration | AURIVON'}
        description="Sign in or register your jewellery shop on AURIVON."
        canonicalPath={`/jeweller/${mode}`}
        noindex
      />
      <div className="mx-auto max-w-md rounded-3xl border border-[#B38738]/30 bg-white p-7 shadow-sm">
        <Link to="/" className="font-display block text-center text-3xl font-bold tracking-wider text-[#722631]">
          AURIVON
        </Link>
        <p className="mt-1 text-center text-xs font-medium text-[#B38738]">
          Jeweller Portal • {mode === 'login' ? 'Sign In' : 'Open Your Online Shop'}
        </p>

        {effectiveStep === 'profile_missing' && (
          <div className="mt-6 space-y-4 text-center">
            <h2 className="font-display text-2xl font-semibold text-[#722631]">Profile Role Unavailable</h2>
            <p className="text-sm text-neutral-600">
              You are signed in as {user?.email}, but your profile role could not be loaded. Ensure the AURIVON database schema migrations (`profiles.role`, `jeweller_profiles`) have been applied.
            </p>
            <button
              type="button"
              onClick={signOut}
              className="rounded-full border border-neutral-300 px-5 py-2 text-sm font-medium text-[#252525]"
            >
              Sign Out
            </button>
          </div>
        )}

        {effectiveStep === 'admin_blocked' && (
          <div className="mt-6 space-y-4 text-center">
            <h2 className="font-display text-2xl font-semibold text-[#722631]">Admin Account Protected</h2>
            <p className="text-sm text-neutral-600">
              Admin and Super Admin accounts cannot be converted, modified, or downgraded through Jeweller registration.
            </p>
            <div className="flex justify-center gap-3">
              <Link to="/admin/dashboard" className="rounded-full bg-[#722631] px-5 py-2.5 text-sm text-white">
                Admin Panel
              </Link>
              <Link to="/" className="rounded-full border border-neutral-300 px-5 py-2.5 text-sm text-[#252525]">
                Home
              </Link>
            </div>
          </div>
        )}

        {effectiveStep === 'confirm_upgrade' && (
          <div className="mt-6 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#252525]">Switch to Jeweller Account?</h2>
            <p className="text-sm text-neutral-600">
              You are currently signed in as a <strong>Customer</strong> ({user?.email}). Confirm below only if you want to enable Jeweller access and set up a shop on AURIVON.
            </p>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button
              type="button"
              disabled={loading}
              onClick={handleConfirmJewellerUpgrade}
              className="w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white hover:bg-[#581C25] disabled:opacity-50"
            >
              {loading ? 'Updating role...' : 'Confirm & Continue to Shop Setup'}
            </button>
            <Link
              to="/"
              className="block w-full rounded-full border border-neutral-300 py-2.5 text-center text-sm font-medium text-[#252525]"
            >
              Stay as Customer
            </Link>
          </div>
        )}

        {effectiveStep === 'account' && mode === 'login' && (
          <form onSubmit={handleLogin} className="mt-6 space-y-3.5">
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
              {loading ? 'Signing in...' : 'Sign In to Shop'}
            </button>
            <GoogleAuthButton onClick={handleGoogleAuth} />
            <p className="pt-2 text-center text-xs text-neutral-600">
              New shop?{' '}
              <Link to="/jeweller/register" className="font-medium text-[#722631] hover:underline">
                Register your jewellery shop
              </Link>
            </p>
          </form>
        )}

        {effectiveStep === 'account' && mode === 'register' && (
          <form onSubmit={handleRegisterAccount} className="mt-6 space-y-3.5">
            <input
              type="text"
              required
              placeholder="Owner Full Name"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
            />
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
              placeholder="Create Password (min 6 chars)"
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
              {loading ? 'Creating account...' : 'Continue to Shop Setup'}
            </button>
            <GoogleAuthButton onClick={handleGoogleAuth} />
            <p className="pt-2 text-center text-xs text-neutral-600">
              Already registered?{' '}
              <Link to="/jeweller/login" className="font-medium text-[#722631] hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        )}

        {effectiveStep === 'shop' && (
          <form onSubmit={handleCreateShop} className="mt-6 space-y-4">
            <ImageUploader
              bucket="shop-media"
              userId={createdUserId}
              folderPrefix="profile"
              squareCropPreview
              label="Shop Profile Picture (Required)"
              images={profileImg}
              onChange={setProfileImg}
            />

            <input
              type="text"
              required
              placeholder="Shop / Boutique Name"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
            />

            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value as 'physical_shop' | 'online_only' | 'home_based')}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
            >
              <option value="physical_shop">Physical Jewellery Shop</option>
              <option value="online_only">Online-Only Jewellery Business</option>
              <option value="home_based">Home-Based Jewellery Business</option>
            </select>

            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Locality (e.g. Dighori)"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="text"
                required
                placeholder="City (e.g. Nagpur)"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                maxLength={6}
                placeholder="PIN Code"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
              <input
                type="tel"
                required
                placeholder="Private Phone (Not public)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
            </div>

            {businessType === 'physical_shop' && (
              <input
                type="text"
                placeholder="Showroom Street Address (Optional)"
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
            )}

            <div className="flex flex-wrap gap-4 text-xs text-[#252525]">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={deliveryEnabled} onChange={(e) => setDeliveryEnabled(e.target.checked)} className="accent-[#722631]" />
                Courier Delivery Enabled
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={collectionEnabled} onChange={(e) => setCollectionEnabled(e.target.checked)} className="accent-[#722631]" />
                Shop Collection Enabled
              </label>
            </div>

            <p className="text-[11px] text-neutral-500">
              Your phone number and street address stay private and are never shown to customers.
            </p>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white hover:bg-[#581C25] disabled:opacity-50"
            >
              {loading ? 'Saving Shop...' : 'Complete Registration'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
