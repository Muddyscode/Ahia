import { timingSafeEqual } from 'node:crypto';
import { after } from 'next/server';
import { receive, type Update } from '@/lib/telegram';

export const maxDuration = 120;

/** For a live site: Telegram sends each message here. Only Telegram knows the secret. */
export async function POST(req: Request) {
  const secret = Buffer.from(process.env.TELEGRAM_WEBHOOK_SECRET ?? '');
  const given = Buffer.from(req.headers.get('x-telegram-bot-api-secret-token') ?? '');
  if (!secret.length || secret.length !== given.length || !timingSafeEqual(secret, given)) return new Response('Not found', { status: 404 });
  const later = await receive((await req.json()) as Update);
  if (later) after(later);
  return new Response('ok');
}
