import { AvailabilityStatus } from '../types';

export function formatINR(amount: number): string {
  const hasFraction = Math.round(amount * 100) % 100 !== 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'item'}-${suffix}`;
}

export function availabilityBadge(status: AvailabilityStatus, quantity?: number) {
  if (status === 'out_of_stock' || quantity === 0) {
    return { label: 'Out of Stock', cls: 'bg-red-50 text-red-700 border-red-200' };
  }
  if (status === 'temporarily_unavailable') {
    return { label: 'Temporarily Unavailable', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (status === 'low_stock') {
    return { label: 'Low Stock', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (status === 'archived') {
    return { label: 'Archived', cls: 'bg-neutral-100 text-neutral-600 border-neutral-200' };
  }
  return { label: 'In Stock', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Please upload a JPG, PNG, or WebP image.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image size must be 5 MB or less.';
  }
  return null;
}

export function formatDistance(km?: number | null): string | null {
  if (km === null || km === undefined) return null;
  if (km < 1) return `${Math.round(km * 1000)} m away`;
  return `${km.toFixed(1)} km away`;
}
