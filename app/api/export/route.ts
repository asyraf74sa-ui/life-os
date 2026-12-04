import { ownerClient } from '@/lib/supabase/server';

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  const owner = await ownerClient();
  if (owner.status !== 'owner') {
    const status = owner.status === 'forbidden' ? 403 : owner.status === 'signed_out' ? 401 : 503;
    return Response.json({ error: 'The export requires an enrolled owner session.' }, { status, headers });
  }
  const { data, error } = await owner.client.rpc('export_life_os');
  if (error || !data) return Response.json({ error: 'The export could not be generated.' }, { status: 503, headers });
  return Response.json(data, { headers: { ...headers, 'Content-Disposition': 'attachment; filename="life-os-export.json"' } });
}
