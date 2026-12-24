export async function extractFunctionError(fnErr: any, fallback = 'Action failed'): Promise<string> {
  if (!fnErr) return fallback;
  const ctx = fnErr.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) {
        return `${body.error}${ctx.status ? ` (HTTP ${ctx.status})` : ''}`;
      }
    } catch {
      // Ignore JSON parse failure and fall back to text/message
    }
  }
  if (ctx && typeof ctx.text === 'function') {
    try {
      const txt = await ctx.text();
      if (txt) return `${txt}${ctx.status ? ` (HTTP ${ctx.status})` : ''}`;
    } catch {
      // Ignore text read failure
    }
  }
  return fnErr.message || fallback;
}
