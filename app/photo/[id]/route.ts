import { run } from '@/lib/db';
import { SHOPS_OPEN } from '@/lib/env';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Item photos are public, like the shop page they appear on. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [photo] = SHOPS_OPEN && UUID.test(id) ? await run<{ type: string; bytes: Uint8Array<ArrayBuffer> }>('select type, bytes from photos where item_id = $1', [id]) : [];
  if (!photo) return new Response('Not found', { status: 404 });
  return new Response(new Blob([photo.bytes]), {
    headers: { 'content-type': photo.type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
  });
}
