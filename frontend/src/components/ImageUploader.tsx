import { useRef, useState } from 'react';
import { Camera, ImagePlus, Star, Trash2, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { validateImageFile } from '../lib/format';

export interface UploadedImage {
  url: string;
  path: string;
  isPrimary?: boolean;
}

interface ImageUploaderProps {
  bucket: 'product-images' | 'shop-media' | 'return-evidence' | 'seller-documents';
  userId: string;
  folderPrefix?: string;
  multiple?: boolean;
  squareCropPreview?: boolean;
  images: UploadedImage[];
  onChange: (images: UploadedImage[]) => void;
  label?: string;
}

export function ImageUploader({
  bucket,
  userId,
  folderPrefix = 'uploads',
  multiple = false,
  squareCropPreview = false,
  images,
  onChange,
  label = 'Upload Photographs',
}: ImageUploaderProps) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');

  const handleFiles = async (fileList: FileList | null, replaceIndex?: number) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setUploading(true);

    try {
      const files = Array.from(fileList);
      const uploaded: UploadedImage[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const validationErr = validateImageFile(file);
        if (validationErr) {
          setError(validationErr);
          continue;
        }

        setProgressText(`Uploading ${i + 1} of ${files.length}...`);
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
        const filePath = `${userId}/${folderPrefix}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

        const { error: uploadErr } = await supabase.storage
          .from(bucket)
          .upload(filePath, file, { cacheControl: '3600', upsert: false });

        if (uploadErr) {
          throw new Error(uploadErr.message);
        }

        const { data: pub } = supabase.storage.from(bucket).getPublicUrl(filePath);
        uploaded.push({
          url: pub.publicUrl,
          path: filePath,
          isPrimary: false,
        });
      }

      if (uploaded.length === 0) return;

      if (typeof replaceIndex === 'number') {
        const next = [...images];
        const wasPrimary = next[replaceIndex]?.isPrimary;
        next[replaceIndex] = { ...uploaded[0], isPrimary: wasPrimary };
        onChange(next);
      } else if (!multiple) {
        onChange([{ ...uploaded[0], isPrimary: true }]);
      } else {
        const combined = [...images, ...uploaded];
        if (!combined.some((img) => img.isPrimary) && combined.length > 0) {
          combined[0].isPrimary = true;
        }
        onChange(combined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      setProgressText('');
      if (galleryRef.current) galleryRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  };

  const removeImage = (index: number) => {
    const next = images.filter((_, idx) => idx !== index);
    if (next.length > 0 && !next.some((img) => img.isPrimary)) {
      next[0].isPrimary = true;
    }
    onChange(next);
  };

  const setPrimary = (index: number) => {
    onChange(images.map((img, idx) => ({ ...img, isPrimary: idx === index })));
  };

  return (
    <div>
      <label className="block text-sm font-medium text-[#252525]">{label}</label>
      <p className="mt-0.5 text-xs text-neutral-500">JPG, PNG or WebP up to 5 MB each.</p>

      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-xl border border-[#722631] bg-[#722631]/5 px-4 py-2.5 text-sm font-medium text-[#722631] transition hover:bg-[#722631]/10 disabled:opacity-50"
        >
          <Camera className="h-4 w-4" />
          Take Photo
        </button>

        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 rounded-xl border border-[#B38738] bg-[#FAF8F5] px-4 py-2.5 text-sm font-medium text-[#252525] transition hover:bg-[#B38738]/10 disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4 text-[#B38738]" />
          Choose from Gallery
        </button>

        <input
          ref={cameraRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          multiple={multiple}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple={multiple}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>

      {uploading && (
        <p className="mt-2 text-xs font-medium text-[#B38738]">{progressText || 'Uploading...'}</p>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      {images.length > 0 && (
        <div className={`mt-4 grid gap-3 ${multiple ? 'grid-cols-2 sm:grid-cols-4' : 'max-w-[180px]'}`}>
          {images.map((img, idx) => (
            <div
              key={`${img.path}-${idx}`}
              className={`relative overflow-hidden border bg-[#FAF8F5] ${
                squareCropPreview ? 'aspect-square rounded-full' : 'aspect-square rounded-xl'
              } ${img.isPrimary ? 'border-2 border-[#722631]' : 'border-neutral-200'}`}
            >
              <img src={img.url} alt={`Upload ${idx + 1}`} className="h-full w-full object-cover" />

              <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                {multiple && (
                  <button
                    type="button"
                    onClick={() => setPrimary(idx)}
                    title="Set as primary image"
                    className={`rounded-full px-2 py-1 text-[10px] font-medium shadow ${
                      img.isPrimary ? 'bg-[#722631] text-white' : 'bg-white/90 text-[#252525]'
                    }`}
                  >
                    <Star className="inline h-3 w-3 mr-0.5" />
                    {img.isPrimary ? 'Primary' : 'Main'}
                  </button>
                )}
                {!multiple && (
                  <button
                    type="button"
                    onClick={() => galleryRef.current?.click()}
                    title="Replace image"
                    className="rounded-full bg-white/90 p-1.5 text-[#252525] shadow"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeImage(idx)}
                  title="Remove image"
                  className="ml-auto rounded-full bg-white/90 p-1.5 text-red-600 shadow hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
