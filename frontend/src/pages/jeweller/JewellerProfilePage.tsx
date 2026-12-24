import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import { findAreaByPincode, requestBrowserCoordinates } from '../../lib/geo';
import { slugify } from '../../lib/format';
import { ImageUploader, UploadedImage } from '../../components/ImageUploader';
import { JewellerLayout } from './JewellerLayout';

export function JewellerProfilePage() {
  const { user } = useAuth();
  const [sellerId, setSellerId] = useState<string | null>(null);
  const [shopName, setShopName] = useState('');
  const [description, setDescription] = useState('');
  const [businessType, setBusinessType] = useState<'physical_shop' | 'online_only' | 'home_based'>('physical_shop');
  const [locality, setLocality] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [collectionEnabled, setCollectionEnabled] = useState(false);

  const [profileImg, setProfileImg] = useState<UploadedImage[]>([]);
  const [coverImg, setCoverImg] = useState<UploadedImage[]>([]);

  // Private contact details (isolated table — never exposed publicly)
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [fullAddress, setFullAddress] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      const { data: shop } = await supabase
        .from('jeweller_profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (shop) {
        setSellerId(shop.id);
        setShopName(shop.shop_name);
        setDescription(shop.description ?? '');
        setBusinessType(shop.business_type);
        setLocality(shop.locality);
        setCity(shop.city);
        setPincode(shop.pincode);
        setLatitude(shop.latitude);
        setLongitude(shop.longitude);
        setDeliveryEnabled(shop.delivery_enabled);
        setCollectionEnabled(shop.collection_enabled);
        if (shop.profile_image) setProfileImg([{ url: shop.profile_image, path: 'profile' }]);
        if (shop.cover_image) setCoverImg([{ url: shop.cover_image, path: 'cover' }]);

        const { data: priv } = await supabase
          .from('jeweller_private_contacts')
          .select('*')
          .eq('seller_id', shop.id)
          .maybeSingle();

        if (priv) {
          setPhone(priv.phone ?? '');
          setWhatsapp(priv.whatsapp ?? '');
          setFullAddress(priv.full_address ?? '');
        }
      }
      setLoading(false);
    })();
  }, [user]);

  const detectShopCoords = async () => {
    try {
      const coords = await requestBrowserCoordinates();
      setLatitude(coords.latitude);
      setLongitude(coords.longitude);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to detect GPS coordinates.');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (profileImg.length === 0) {
      setError('Shop Profile Picture is mandatory.');
      return;
    }

    setSaving(true);
    try {
      const matched = findAreaByPincode(pincode);
      const lat = latitude ?? matched?.latitude ?? null;
      const lng = longitude ?? matched?.longitude ?? null;

      let currentSellerId = sellerId;
      if (sellerId) {
        const { error: updErr } = await supabase
          .from('jeweller_profiles')
          .update({
            shop_name: shopName.trim(),
            description: description.trim(),
            business_type: businessType,
            locality: locality.trim(),
            city: city.trim(),
            pincode: pincode.trim(),
            latitude: lat,
            longitude: lng,
            profile_image: profileImg[0].url,
            cover_image: coverImg[0]?.url ?? null,
            delivery_enabled: deliveryEnabled,
            collection_enabled: collectionEnabled,
          })
          .eq('id', sellerId);
        if (updErr) throw new Error(updErr.message);
      } else {
        const { data: created, error: insErr } = await supabase
          .from('jeweller_profiles')
          .insert({
            user_id: user!.id,
            shop_name: shopName.trim(),
            slug: slugify(shopName),
            description: description.trim(),
            business_type: businessType,
            locality: locality.trim(),
            city: city.trim(),
            pincode: pincode.trim(),
            latitude: lat,
            longitude: lng,
            profile_image: profileImg[0].url,
            cover_image: coverImg[0]?.url ?? null,
            delivery_enabled: deliveryEnabled,
            collection_enabled: collectionEnabled,
          })
          .select('id')
          .single();
        if (insErr || !created) throw new Error(insErr?.message ?? 'Failed to save shop profile.');
        currentSellerId = created.id;
        setSellerId(created.id);
      }

      if (currentSellerId) {
        await supabase.from('jeweller_private_contacts').upsert(
          {
            seller_id: currentSellerId,
            phone: phone.trim(),
            whatsapp: whatsapp.trim() || null,
            email: user?.email ?? null,
            full_address: fullAddress.trim() || null,
          },
          { onConflict: 'seller_id' }
        );
      }

      setMessage('Shop profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <JewellerLayout>
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-3xl font-semibold text-[#252525]">Shop Profile</h1>
        <p className="mt-1 text-xs text-neutral-500">
          Your shop name, photo, and locality appear on customer product cards. Private contacts are never shared with buyers.
        </p>

        {loading ? (
          <p className="mt-6 text-sm text-neutral-500">Loading shop profile...</p>
        ) : (
          <form onSubmit={handleSave} className="mt-6 space-y-5 rounded-3xl border border-neutral-200 bg-white p-5 sm:p-7">
            {user && (
              <div className="grid gap-6 sm:grid-cols-2">
                <ImageUploader
                  bucket="shop-media"
                  userId={user.id}
                  folderPrefix="profile"
                  squareCropPreview
                  label="Shop Profile Picture (Required)"
                  images={profileImg}
                  onChange={setProfileImg}
                />
                <ImageUploader
                  bucket="shop-media"
                  userId={user.id}
                  folderPrefix="cover"
                  label="Shop Cover Banner (Optional)"
                  images={coverImg}
                  onChange={setCoverImg}
                />
              </div>
            )}

            <div>
              <label className="text-sm font-medium text-[#252525]">Shop Name</label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="text-sm font-medium text-[#252525]">Business Type</label>
              <select
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value as any)}
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
              >
                <option value="physical_shop">Physical Jewellery Shop</option>
                <option value="online_only">Online-Only Jewellery Business</option>
                <option value="home_based">Home-Based Jewellery Business</option>
              </select>
            </div>

            <div>
              <label className="text-sm font-medium text-[#252525]">About Your Shop</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell customers about your jewellery collection..."
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                placeholder="Locality"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
              />
              <input
                type="text"
                required
                placeholder="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
              />
              <input
                type="text"
                required
                maxLength={6}
                placeholder="PIN Code"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={detectShopCoords}
                className="rounded-full border border-[#B38738] px-3.5 py-1.5 font-medium text-[#252525]"
              >
                Use Current GPS Coordinates
              </button>
              {latitude && longitude && (
                <span className="text-neutral-500">
                  Saved coordinates: {latitude.toFixed(4)}, {longitude.toFixed(4)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-5 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={deliveryEnabled} onChange={(e) => setDeliveryEnabled(e.target.checked)} className="accent-[#722631]" />
                Delivery Available
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={collectionEnabled} onChange={(e) => setCollectionEnabled(e.target.checked)} className="accent-[#722631]" />
                Shop Collection Available
              </label>
            </div>

            <div className="border-t border-neutral-200 pt-4">
              <h2 className="text-sm font-semibold text-[#722631]">Private Contact Details (Hidden from Customers)</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <input
                  type="tel"
                  required
                  placeholder="Phone Number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="tel"
                  placeholder="WhatsApp (Optional)"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className="rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
                />
                {businessType === 'physical_shop' && (
                  <input
                    type="text"
                    placeholder="Full Pickup Address (Optional, private)"
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm"
                  />
                )}
              </div>
            </div>

            {error && <p className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
            {message && <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">{message}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white hover:bg-[#581C25] disabled:opacity-50"
            >
              {saving ? 'Saving Profile...' : 'Save Shop Profile'}
            </button>
          </form>
        )}
      </div>
    </JewellerLayout>
  );
}
