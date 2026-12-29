import { after } from 'next/server';
import { answer } from '@/lib/agent/answer';
import { askBachs, signedByBachs } from '@/lib/bachs';

export const maxDuration = 120;

/** For a live site: Bachs says here that something happened to a payment. We then ask Bachs itself what it was. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!signedByBachs(raw, req.headers.get('x-bachs-signature-v2'))) return new Response('Not from Bachs', { status: 400 });
  const { data } = JSON.parse(raw) as { data?: { checkout_id?: unknown } };
  if (typeof data?.checkout_id !== 'string') return new Response('ok');
  try {
    const chat = await askBachs(data.checkout_id);
    if (chat) after(() => answer(chat, { pause: 0 }));
  } catch (e) {
    // Bachs sends it again when we answer with an error.
    console.error('Bachs:', e instanceof Error ? e.message : e);
    return new Response('Try again', { status: 503 });
  }
  return new Response('ok');
}
