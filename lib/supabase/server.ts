import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { supabaseConfig } from './config';
import type { Database } from './database.types';

export async function serverClient() {
  const config = supabaseConfig();
  if (!config) return null;
  const store = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components are read-only. The Proxy refreshes cookies on page requests.
        }
      },
    },
  });
}

export const ownerClient = cache(async () => {
  const client = await serverClient();
  if (!client) return { status: 'setup' } as const;
  const { data, error } = await client.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub || claims.is_anonymous === true) return { status: 'signed_out' } as const;
  const { data: profile, error: profileError } = await client.from('profiles')
    .select('owner_id').eq('owner_id', claims.sub).maybeSingle();
  if (profileError) return { status: 'unavailable' } as const;
  if (!profile) return { status: 'forbidden' } as const;
  return { status: 'owner', client } as const;
});
