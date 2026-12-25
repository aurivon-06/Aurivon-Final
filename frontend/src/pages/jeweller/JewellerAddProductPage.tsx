import { FormEvent, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import { Category } from '../../types';
import { slugify, formatINR } from '../../lib/format';
import { calculateRentalQuote, RENTAL_X_FACTOR } from '../../lib/rental';
import { ImageUploader, UploadedImage } from '../../components/ImageUploader';
import { JewellerLayout } from './JewellerLayout';

export function JewellerAddProductPage() {
  const { id: editProductId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const reuseId = searchParams.get('reuse');
  const { user } = useAuth();
  const navigate = useNavigate();

  const [sellerId, setSellerId] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);

  // Simple Product Form — NO gold carat, purity, gross weight, net weight, or making charges
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [sku, setSku] = useState('');
  const [description, setDescription] = useState('');
  const [rentalEnabled, setRentalEnabled] = useState(false);
  const [images, setImages] = useState<UploadedImage[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    (async () => {
      setLoading(true);
      const [{ data: shop }, { data: cats }] = await Promise.all([
        supabase.from('jeweller_profiles').select('id').eq('user_id', user.id).maybeSingle(),
        supabase.from('categories').select('*').eq('is_active', true).order('sort_order'),
      ]);

      if (shop) setSellerId(shop.id);
      const catList = (cats as Category[]) ?? [];
      setCategories(catList);
      if (catList.length > 0) setCategoryId(catList[0].id);

      const sourceId = editProductId || reuseId;
      if (sourceId && shop) {
        const { data: prod } = await supabase
          .from('products')
          .select('*')
          .eq('id', sourceId)
          .eq('seller_id', shop.id)
          .single();

        if (prod) {
          setName(reuseId ? `${prod.name} (New Arrival)` : prod.name);
          setCategoryId(prod.category_id);
          setSubcategory(prod.subcategory ?? '');
          setPrice(String(prod.price));
          setQuantity(reuseId ? '1' : String(prod.quantity));
          setSku(reuseId ? '' : prod.sku ?? '');
          setDescription(prod.description ?? '');
          setRentalEnabled(Boolean((prod as any).rental_enabled));

          // Only preload photos when editing; for a New Arrival, seller takes/uploads fresh photos
          if (editProductId) {
            const { data: imgs } = await supabase
              .from('product_images')
              .select('image_url, storage_path, is_primary')
              .eq('product_id', prod.id)
              .order('sort_order');

            setImages(
              (imgs ?? []).map((i: any) => ({
                url: i.image_url,
                path: i.storage_path,
                isPrimary: i.is_primary,
              }))
            );
          }
        }
      }
      setLoading(false);
    })();
  }, [user, editProductId, reuseId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!sellerId) {
      setError('Complete your Shop Profile before adding products.');
      return;
    }
    if (images.length === 0) {
      setError('Please upload at least one photograph of the jewellery.');
      return;
    }

    const numericPrice = Number(price);
    const numericQty = Number(quantity);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setError('Enter a valid selling price.');
      return;
    }
    if (!Number.isInteger(numericQty) || numericQty < 0) {
      setError('Quantity cannot be negative.');
      return;
    }

    setSaving(true);
    try {
      const primary = images.find((i) => i.isPrimary) ?? images[0];
      const availability =
        numericQty === 0 ? 'out_of_stock' : numericQty <= 3 ? 'low_stock' : 'available';

      let productId = editProductId;

      if (editProductId) {
        const { error: updErr } = await supabase
          .from('products')
          .update({
            name: name.trim(),
            category_id: categoryId,
            subcategory: subcategory.trim() || null,
            price: numericPrice,
            quantity: numericQty,
            sku: sku.trim() || null,
            description: description.trim(),
            primary_image: primary.url,
            availability_status: availability,
          })
          .eq('id', editProductId)
          .eq('seller_id', sellerId);

        if (updErr) throw new Error(updErr.message);

        await supabase.from('product_images').delete().eq('product_id', editProductId);
      } else {
        const { data: created, error: insErr } = await supabase
          .from('products')
          .insert({
            seller_id: sellerId,
            name: name.trim(),
            slug: slugify(name),
            category_id: categoryId,
            subcategory: subcategory.trim() || null,
            price: numericPrice,
            quantity: numericQty,
            sku: sku.trim() || null,
            description: description.trim(),
            primary_image: primary.url,
            availability_status: availability,
          })
          .select('id')
          .single();

        if (insErr || !created) throw new Error(insErr?.message ?? 'Failed to add product.');
        productId = created.id;

        if (numericQty > 0) {
          await supabase.rpc('adjust_product_stock', {
            p_product_id: created.id,
            p_change_amount: 0,
            p_movement_type: 'restock',
            p_note: 'Initial stock on creation',
          });
        }
      }

      if (productId) {
        // Best-effort update for rental_enabled (requires 009_rental_jewellery.sql migration)
        await supabase
          .from('products')
          .update({ rental_enabled: rentalEnabled } as any)
          .eq('id', productId)
          .eq('seller_id', sellerId);

        await supabase.from('product_images').insert(
          images.map((img, idx) => ({
            product_id: productId,
            image_url: img.url,
            storage_path: img.path,
            is_primary: img.url === primary.url,
            sort_order: idx,
          }))
        );
      }

      navigate('/jeweller/products');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <JewellerLayout>
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-3xl font-semibold text-[#252525]">
          {editProductId ? 'Edit Jewellery' : reuseId ? 'Add New Arrival' : 'Add Jewellery'}
        </h1>
        <p className="mt-1 text-xs text-neutral-500">
          Snap or pick photographs, enter simple product details, and publish to local customers.
        </p>

        {loading ? (
          <p className="mt-6 text-sm text-neutral-500">Loading form...</p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5 rounded-3xl border border-neutral-200 bg-white p-5 sm:p-7">
            {user && (
              <ImageUploader
                bucket="product-images"
                userId={user.id}
                folderPrefix="products"
                multiple
                label="Product Photographs (Required)"
                images={images}
                onChange={setImages}
              />
            )}

            <div>
              <label className="text-sm font-medium text-[#252525]">Product Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Oxidised Peacock Jhumka Earrings"
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-sm font-medium text-[#252525]">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-[#252525]">Subcategory (Optional)</label>
                <input
                  type="text"
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  placeholder="e.g. Jhumka, Choker, Kundan"
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="text-sm font-medium text-[#252525]">Selling Price (₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="1"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="e.g. 499"
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-[#252525]">Available Quantity</label>
                <input
                  type="number"
                  required
                  min={0}
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-[#252525]">SKU / Code (Optional)</label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. JHM-104"
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-[#252525]">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe look, finish, occasion, or styling tips..."
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm focus:border-[#B38738] focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#B38738]/30 bg-[#FAF8F5] p-3.5">
              <input
                type="checkbox"
                checked={rentalEnabled}
                onChange={(e) => setRentalEnabled(e.target.checked)}
                className="mt-0.5 accent-[#722631]"
              />
              <span className="text-xs text-[#252525]">
                <span className="block font-semibold">Offer this piece for daily rental</span>
                <span className="mt-0.5 block text-neutral-600">
                  Customers can rent at {(RENTAL_X_FACTOR * 100).toFixed(0)}%/day (
                  {Number(price) > 0
                    ? `${formatINR(calculateRentalQuote(Number(price), 1).dailyRate)}/day`
                    : 'day × X_Factor × cost'}
                  ).
                </span>
              </span>
            </label>

            {error && <p className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-full bg-[#722631] py-3 text-sm font-medium text-white transition hover:bg-[#581C25] disabled:opacity-50"
            >
              {saving ? 'Saving Jewellery...' : editProductId ? 'Save Changes' : 'Publish Jewellery'}
            </button>
          </form>
        )}
      </div>
    </JewellerLayout>
  );
}
