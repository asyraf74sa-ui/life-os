export function supabaseConfig() {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = process.env;
  const url = NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return null;

  try {
    const endpoint = new URL(url);
    if (endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && endpoint.hostname === '127.0.0.1')) {
      return { url, key };
    }
  } catch {
    return null;
  }
  return null;
}
