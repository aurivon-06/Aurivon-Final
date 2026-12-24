export function sanitizeRedirectPath(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.includes('\\')) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'https://aurivon.local');
    if (parsed.origin !== 'https://aurivon.local') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function buildOAuthCallbackUrl(
  origin: string,
  nextPath: string | null | undefined,
  portal: 'customer' | 'jeweller' | 'admin' = 'customer'
): string {
  const defaultPath =
    portal === 'jeweller' ? '/jeweller/register' : portal === 'admin' ? '/admin/dashboard' : '/';
  const safeNext = sanitizeRedirectPath(nextPath, defaultPath);
  return `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}&portal=${portal}`;
}
