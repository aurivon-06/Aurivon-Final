import { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, RefreshCw, Sparkles, Star, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { validateImageFile } from '../lib/format';
import { analyzeAndEnhanceProductImage, EnhancedImageResult } from '../lib/imageEnhancer';

export interface UploadedImage {
  url: string;
  path: string;
  isPrimary?: boolean;
}

interface PendingProductPhoto {
  originalFile: File;
  enhanced: EnhancedImageResult;
  replaceIndex?: number;
}

interface ImageUploaderProps {
  bucket: 'product-images' | 'shop-media' | 'return-evidence' | 'seller-documents';
  userId: string;
  folderPrefix?: string;
  multiple?: boolean;
  squareCropPreview?: boolean;
  enableProductEnhancer?: boolean;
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
  enableProductEnhancer,
  images,
  onChange,
  label = 'Upload Photographs',
}: ImageUploaderProps) {
  const useEnhancer = enableProductEnhancer ?? bucket === 'product-images';
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');
  const [pendingQueue, setPendingQueue] = useState<PendingProductPhoto[]>([]);

  useEffect(() => {
    return () => {
      for (const item of pendingQueue) {
        URL.revokeObjectURL(item.enhanced.originalPreviewUrl);
      }
    };
  }, [pendingQueue]);

  const uploadValidatedFiles = async (filesToUpload: File[], replaceIndex?: number) => {
    if (filesToUpload.length === 0) return;
    setError('');
    setUploading(true);

    try {
      const uploaded: UploadedImage[] = [];

      for (let i = 0; i < filesToUpload.length; i++) {
        const file = filesToUpload[i];
        setProgressText(`Uploading ${i + 1} of ${filesToUpload.length}...`);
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

  const handleFiles = async (fileList: FileList | null, replaceIndex?: number) => {
    if (!fileList || fileList.length === 0) return;
    setError('');

    const validFiles: File[] = [];
    for (const file of Array.from(fileList)) {
      const validationErr = validateImageFile(file);
      if (validationErr) {
        setError(validationErr);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      if (galleryRef.current) galleryRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
      return;
    }

    // Only run quality check & auto-enhance for product photos, never profile/cover/doc uploads
    if (!useEnhancer) {
      await uploadValidatedFiles(validFiles, replaceIndex);
      return;
    }

    setAnalyzing(true);
    try {
      const analyzed: PendingProductPhoto[] = [];
      for (const file of validFiles) {
        const enhanced = await analyzeAndEnhanceProductImage(file);
        analyzed.push({ originalFile: file, enhanced, replaceIndex });
      }
      setPendingQueue((prev) => [...prev, ...analyzed]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze image.');
    } finally {
      setAnalyzing(false);
      if (galleryRef.current) galleryRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  };

  const resolvePending = async (index: number, useEnhancedVersion: boolean) => {
    const target = pendingQueue[index];
    if (!target) return;
    const chosenFile = useEnhancedVersion ? target.enhanced.file : target.originalFile;
    URL.revokeObjectURL(target.enhanced.originalPreviewUrl);
    setPendingQueue((prev) => prev.filter((_, idx) => idx !== index));
    await uploadValidatedFiles([chosenFile], target.replaceIndex);
  };

  const dismissPending = (index: number) => {
    const target = pendingQueue[index];
    if (target) {
      URL.revokeObjectURL(target.enhanced.originalPreviewUrl);
    }
    setPendingQueue((prev) => prev.filter((_, idx) => idx !== index));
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
      <p className="mt-0.5 text-xs text-neutral-500">
        JPG, PNG or WebP up to 5 MB each.
        {useEnhancer && ' Product photos are automatically checked for blur & lighting with free Auto-Enhance.'}
      </p>

      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          disabled={uploading || analyzing}
          className="inline-flex items-center gap-2 rounded-xl border border-[#722631] bg-[#722631]/5 px-4 py-2.5 text-sm font-medium text-[#722631] transition hover:bg-[#722631]/10 disabled:opacity-50"
        >
          <Camera className="h-4 w-4" />
          Take Photo
        </button>

        <button
          type="button"
          onClick={() => galleryRef.current?.click()}
          disabled={uploading || analyzing}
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
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple={multiple}
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>

      {analyzing && (
        <p className="mt-2 text-xs font-medium text-[#722631]">
          Checking sharpness & lighting in browser...
        </p>
      )}
      {uploading && (
        <p className="mt-2 text-xs font-medium text-[#B38738]">{progressText || 'Uploading...'}</p>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      {/* Product Photo Quality & Auto-Enhance Preview Queue */}
      {useEnhancer && pendingQueue.length > 0 && (
        <div className="mt-4 space-y-3">
          {pendingQueue.map((item, idx) => {
            const { report, originalPreviewUrl, previewUrl } = item.enhanced;
            const badgeCls =
              report.qualityLabel === 'Good'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : report.qualityLabel === 'Fair'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-red-50 text-red-700 border-red-200';

            return (
              <div
                key={`${item.originalFile.name}-${idx}`}
                className="rounded-2xl border border-[#B38738]/40 bg-[#FAF8F5] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#722631]" />
                    <span className="text-xs font-semibold text-[#252525]">
                      Photo Quality Check ({report.width}×{report.height}px)
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeCls}`}>
                      {report.qualityLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissPending(idx)}
                    aria-label="Discard pending photo"
                    className="rounded-full p-1 text-neutral-500 hover:bg-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {report.warnings.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-amber-900">
                    {report.warnings.map((w) => (
                      <li key={w}>• {w}</li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-neutral-500">Original</p>
                    <img
                      src={originalPreviewUrl}
                      alt="Original preview"
                      className="aspect-[4/5] w-full rounded-xl border border-neutral-200 bg-white object-cover"
                    />
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-medium text-[#722631]">
                      Auto-Enhanced (Sharper + Balanced)
                    </p>
                    <img
                      src={previewUrl}
                      alt="Auto-enhanced preview"
                      className="aspect-[4/5] w-full rounded-xl border border-[#722631]/40 bg-white object-cover"
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => void resolvePending(idx, true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#722631] px-4 py-2 text-xs font-medium text-white hover:bg-[#581C25] disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Upload Enhanced
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => void resolvePending(idx, false)}
                    className="rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-[#252525] hover:bg-neutral-50 disabled:opacity-50"
                  >
                    Keep Original
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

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
                    <Star className="mr-0.5 inline h-3 w-3" />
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
