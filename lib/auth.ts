import 'server-only';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { all, run } from './db';
import { ADMIN_PHONES, SHOPS_OPEN, TEST_MODE } from './env';

const COOKIE = 'ahia_session';
const DAYS = 30;
const CODE_MINUTES = 10;
const MAX_TRIES = 5;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

export type Owner = { id: string; phone: string };

/** Makes a sign-in code. Returns it only in test mode, where there is no WhatsApp yet to send it. */
export async function sendCode(phone: string): Promise<{ code?: string; error?: string }> {
  if (!TEST_MODE) return { error: 'We cannot send codes yet. Please try again soon.' };
  const recent = await run(`select 1 from login_codes where phone = $1 and sent_at > now() - interval '20 seconds'`, [phone]);
  if (recent.length) return { error: 'We just sent one. Wait a few seconds, then ask again.' };
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await run(
    `insert into login_codes (phone, code_hash) values ($1, $2)
     on conflict (phone) do update set code_hash = excluded.code_hash, tries = 0, sent_at = now()`,
    [phone, hash(phone + code)],
  );
  return { code };
}

export async function checkCode(phone: string, code: string): Promise<boolean> {
  // The try is counted before the code is looked at, so guesses sent at the same time all count.
  const [row] = await run<{ code_hash: string }>(
    `update login_codes set tries = tries + 1
     where phone = $1 and tries < $2 and sent_at > now() - make_interval(mins => $3) returning code_hash`,
    [phone, MAX_TRIES, CODE_MINUTES],
  );
  if (!row || !timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hash(phone + code)))) return false;

  const token = randomBytes(32).toString('base64url');
  await all(async (q) => {
    await q('delete from login_codes where phone = $1', [phone]);
    const [owner] = await q<{ id: string }>(
      'insert into owners (phone) values ($1) on conflict (phone) do update set phone = excluded.phone returning id', [phone]);
    await q('insert into sessions values ($1, $2, now() + make_interval(days => $3))', [hash(token), owner.id, DAYS]);
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && !TEST_MODE, path: '/', maxAge: DAYS * 86400,
  });
  return true;
}

export const currentOwner = cache(async (): Promise<Owner | null> => {
  const token = (await cookies()).get(COOKIE)?.value; // First, so these pages are never built ahead of time.
  if (!SHOPS_OPEN || !token) return null;
  const [owner] = await run<Owner>(
    'select o.id, o.phone from sessions s join owners o on o.id = s.owner_id where s.token_hash = $1 and s.expires_at > now()',
    [hash(token)],
  );
  return owner ?? null;
});

export async function requireOwner(): Promise<Owner> {
  return (await currentOwner()) ?? redirect('/open');
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await run('delete from sessions where token_hash = $1', [hash(token)]);
  jar.delete(COOKIE);
}

export const isAdmin = (o: Owner | null) => Boolean(o && ADMIN_PHONES.includes(o.phone));
