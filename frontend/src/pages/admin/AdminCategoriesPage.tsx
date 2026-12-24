import { FormEvent, useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { slugify } from '../../lib/format';
import { getCategoryImageUrl, onJewelleryImageError } from '../../lib/imageFallbacks';
import { AdminLayout } from './AdminLayout';

export function AdminCategoriesPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('categories').select('*').order('sort_order');
    setCategories(data ?? []);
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

  const addCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !imageUrl.trim()) return;
    await supabase.from('categories').insert({
      name: name.trim(),
      slug: slugify(name).replace(/-[a-z0-9]{4}$/, ''),
      image_url: imageUrl.trim(),
      description: description.trim(),
      sort_order: categories.length + 1,
    });
    setName('');
    setImageUrl('');
    setDescription('');
    load();
  };

  const toggleActive = async (cat: any) => {
    await supabase.from('categories').update({ is_active: !cat.is_active }).eq('id', cat.id);
    load();
  };

  const renameCategory = async (cat: any) => {
    const nextName = window.prompt('Edit category name', cat.name);
    if (!nextName || !nextName.trim()) return;
    await supabase.from('categories').update({ name: nextName.trim() }).eq('id', cat.id);
    load();
  };

  return (
    <AdminLayout>
      <h1 className="font-display text-3xl font-semibold text-[#252525]">Category Management</h1>

      <form onSubmit={addCategory} className="mt-5 grid gap-3 rounded-2xl border border-neutral-200 bg-white p-5 sm:grid-cols-4">
        <input
          type="text"
          required
          placeholder="Category Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-xl border border-neutral-200 px-3 py-2 text-sm"
        />
        <input
          type="url"
          required
          placeholder="Category Image URL"
          value={imageUrl}
          onChange={(e) => setImageUrl(e.target.value)}
          className="rounded-xl border border-neutral-200 px-3 py-2 text-sm"
        />
        <input
          type="text"
          placeholder="Short description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-xl border border-neutral-200 px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-full bg-[#722631] px-4 py-2 text-sm font-medium text-white">
          Add Category
        </button>
      </form>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat) => (
          <div key={cat.id} className="flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3.5">
            <img
              src={getCategoryImageUrl(cat.slug, cat.image_url)}
              alt={cat.name}
              onError={onJewelleryImageError}
              className="h-14 w-14 rounded-xl object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-sm text-[#252525]">{cat.name}</p>
              <p className="text-xs text-neutral-500">{cat.is_active ? 'Active' : 'Disabled'}</p>
            </div>
            <div className="flex gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => renameCategory(cat)}
                className="rounded-full border border-neutral-200 px-2.5 py-1"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => toggleActive(cat)}
                className="rounded-full bg-[#FAF8F5] px-2.5 py-1 font-medium text-[#722631]"
              >
                {cat.is_active ? 'Disable' : 'Enable'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}
