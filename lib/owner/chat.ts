import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { passOn, tellNewArea, tellWaiting } from '@/lib/agent/answer';
import { askForOwner } from '@/lib/agent/gemini';
import { all, run, type Run } from '@/lib/db';
import { naira } from '@/lib/money';
import { cancelOrder, keepOrder, refundOrder, sendOn } from '@/lib/order-moves';
import { refundOf } from '@/lib/orders';
import { areasOf, itemsOf, lessonsOf, ordersOf, today, yoursOf, type ShopRow } from '@/lib/shop-data';
import { telegram } from '@/lib/telegram-api';
import { report } from './news';
import { ownerPrompt } from './prompt';
import { checkChange, checkOwner, find, needsYes, newPrice, numbersIn, priceOf, saysYes, tidyOwner, totalOf, type Change, type OwnerAnswer, type OwnerView } from './rules';

export type AskOwner = (prompt: string) => Promise<OwnerAnswer>;
export type OwnerTools = { ask?: AskOwner; pause?: number };
type Pending = { changes: Change[]; message: string };
type ChatRow = { owner_id: string; telegram: string | null; answered_id: string; pending: Pending | null };
type Message = { id: string; who: 'owner' | 'ahia'; body: string; web: boolean };

const MOST_A_DAY = 200;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

/* ---------- the chat itself ---------- */
/** Opens the owner's chat the first time. If tonight's report hour has passed, reports begin tomorrow. */
export const openChat = (ownerId: string) =>
  run(`insert into owner_chats (owner_id, reported_on) select $1, case when extract(hour from l.t) >= 21 then l.t::date end from (select now() at time zone 'Africa/Lagos' as t) l on conflict do nothing`, [ownerId]);

export const ownerMessages = (ownerId: string) =>
  run<{ id: string; who: 'owner' | 'ahia'; body: string; failed: boolean; time: string }>(
    `select * from (select id, who, body, failed, to_char(at at time zone 'Africa/Lagos', 'HH24:MI') as time from owner_messages where owner_id = $1 order by id desc limit 60) m order by id`, [ownerId]);

/** Saves something for the owner and sends it to their Telegram, unless they are writing on the dashboard. */
export async function sayToOwner(ownerId: string, body: string, web = false) {
  const [m] = await run<{ id: string }>(`insert into owner_messages (owner_id, who, body, web) values ($1, 'ahia', $2, $3) returning id::text`, [ownerId, body, web]);
  await deliverToOwner(m.id);
}
export async function deliverToOwner(messageId: string) {
  const [m] = await run<{ body: string; web: boolean; telegram: string | null; buying: boolean }>(
    `select m.body, m.web, c.telegram, exists (select 1 from telegram_people p where p.person = c.telegram) as buying
     from owner_messages m join owner_chats c on c.owner_id = m.owner_id where m.id = $1`, [messageId]);
  if (!m || m.web || !m.telegram || !process.env.TELEGRAM_BOT_TOKEN) return;
  let failed = false;
  try {
    // Right now their messages go to a shop where they are a buyer, so say how to come back.
    await telegram('sendMessage', { chat_id: m.telegram, text: m.buying ? `About your own shop: ${m.body}\n\nSend /manage to answer.` : m.body });
  } catch (e) {
    failed = true;
    console.error('Could not reach the owner:', e instanceof Error ? e.message : e);
  }
  await run('update owner_messages set failed = $2 where id = $1', [messageId, failed]);
}

/* ---------- connecting Telegram ---------- */
/** A code that works once, for ten minutes. Whoever opens it can run the shop, so only its hash is kept. */
export async function newLink(ownerId: string) {
  const secret = randomBytes(16).toString('hex');
  await openChat(ownerId);
  await run(`update owner_chats set link_hash = $2, link_until = now() + interval '10 minutes' where owner_id = $1`, [ownerId, hash(secret)]);
  return `owner_${secret}`;
}
export async function connectTelegram(secret: string, person: string) {
  const owner = await all(async (q) => {
    const [mine] = await q<{ owner_id: string }>('update owner_chats set link_hash = null, link_until = null where link_hash = $1 and link_until > now() returning owner_id', [hash(secret)]);
    if (!mine) return null;
    await q('update owner_chats set telegram = null where telegram = $1', [person]);
    await q('update owner_chats set telegram = $2 where owner_id = $1', [mine.owner_id, person]);
    await q('delete from telegram_people where person = $1', [person]);
    return mine.owner_id;
  });
  if (owner) await sayToOwner(owner, 'You are connected. Text me here to run your shop, the way you would text a person. For example: “White sneakers are now 18k”, “Sold two of them in the market”, “How was today?” If you open a shop here as a buyer, send /manage to come back.');
  return owner;
}
export const ownerOf = async (person: string) => (await run<{ owner_id: string }>('select owner_id from owner_chats where telegram = $1', [person]))[0]?.owner_id ?? null;

/** A message from the owner's Telegram. Seeing the same one twice does no harm. */
export async function readOwner(ownerId: string, text: string, outsideId: string) {
  if (!text.trim()) return () => sayToOwner(ownerId, 'I can only read text for now. Please write it.');
  await run(`insert into owner_messages (owner_id, who, body, outside_id) values ($1, 'owner', $2, $3) on conflict do nothing`, [ownerId, text.trim().slice(0, 1500), outsideId]);
  return () => answerOwner(ownerId);
}

/* ---------- working out what to do ---------- */
export async function lookAtShops(ownerId: string, talk: OwnerView['talk'] = []): Promise<OwnerView> {
  const shops = await run<ShopRow>('select * from shops where owner_id = $1 and opened_at is not null order by created_at', [ownerId]);
  return {
    talk,
    shops: await Promise.all(shops.map(async (shop, n) => {
      const [items, areas, lessons, orders, sums] = await Promise.all([itemsOf(shop.id), areasOf(shop.id), lessonsOf(shop.id), ordersOf(shop.id), today(shop.id)]);
      return { key: `s${n + 1}`, shop, items, areas, lessons, orders, sums: { sold: sums.sold, orders: sums.orders, yours: yoursOf(shop, sums) } };
    })),
  };
}

/** A buyer who never gave a name is saved as “Buyer”. */
const who = (o: { buyer: string }) => (o.buyer === 'Buyer' ? 'the buyer' : o.buyer);
type Later = () => Promise<unknown>;
/** Does one checked change. Returns what to tell the owner, and what has to wait until everything is saved. */
async function apply(q: Run, v: OwnerView, c: Change): Promise<{ line: string; later?: Later }> {
  const { desk, item, size, order, lesson, area } = find(v, c);
  const shop = desk!.shop;
  const many = v.shops.length > 1;
  const title = (s: string) => s.trim().replace(/^./, (x) => x.toUpperCase()).slice(0, 80);
  const where = many ? ` in ${shop.name}` : '';
  switch (c.type) {
    case 'price': {
      const price = newPrice(item!.price, c);
      const [now] = await q<{ lowest: number }>('update items set price = $2, lowest = least(lowest, $2) where id = $1 returning lowest', [item!.id, price]);
      return { line: `${item!.name}: now ${naira(price)}, was ${naira(item!.price)}.${now.lowest < item!.lowest ? ` I will not go below ${naira(now.lowest)}.` : now.lowest < price ? ` Your lowest price is still ${naira(now.lowest)}.` : ''}` };
    }
    case 'lowest': {
      const lowest = newPrice(item!.lowest, c);
      await q('update items set lowest = $2 where id = $1', [item!.id, lowest]);
      return { line: `When buyers bargain for ${item!.name}, I will not go below ${naira(lowest)}.` };
    }
    case 'stock': {
      const name = size ?? c.size!.trim().slice(0, 20);
      const [now] = await q<{ left_count: number }>(
        c.how === 'add'
          ? 'update stock set left_count = greatest(0, left_count + $3) where item_id = $1 and size = $2 returning left_count'
          : 'insert into stock values ($1, $2, 99, $3) on conflict (item_id, size) do update set left_count = excluded.left_count returning left_count', [item!.id, name, c.number]);
      const label = `${item!.name}${name === 'one' ? '' : `, size ${name}`}`;
      // Someone counting the shelf also counts what is sold but still lying there.
      const sold = desk!.orders.filter((o) => ['waiting', 'paid'].includes(o.status)).flatMap((o) => o.lines).filter((l) => l.item_id === item!.id && l.size === name).reduce((t, l) => t + l.quantity, 0);
      const aside = c.how !== 'add' && sold && now.left_count ? ` That is without the ${sold} already sold or set aside. If you counted ${sold === 1 ? 'it' : 'them'} too, tell me.` : '';
      // A buyer may be about to pay for something that is no longer there.
      const paying = now.left_count ? [] : desk!.orders.filter((o) => o.status === 'waiting' && o.lines.some((l) => l.item_id === item!.id && l.size === name));
      const open = paying.map((o) => ` ${title(who(o))} was about to pay for one, order ${o.number}. If that one is gone too, tell me to cancel it.`).join('');
      return { line: now.left_count ? `${label}: ${now.left_count} left.${aside}` : `${label}: finished.${open}`, later: () => tellWaiting(shop.id) };
    }
    case 'add_item': {
      const lowest = priceOf(c.lowest);
      const [row] = await q<{ id: string }>('insert into items (shop_id, name, about, price, lowest) values ($1, $2, $3, $4, $5) returning id',
        [shop.id, title(c.name!), (c.about ?? '').trim().slice(0, 600), c.price, lowest ?? c.price]);
      for (const [n, s] of c.sizes!.entries()) await q('insert into stock values ($1, $2, $3, $4) on conflict do nothing', [row.id, s.size?.trim().slice(0, 20) || 'one', n, s.left]);
      const total = c.sizes!.reduce((t, s) => t + s.left, 0);
      return { line: `${title(c.name!)}: added to ${many ? shop.name : 'your shop'}. ${naira(c.price!)}, ${total} in stock${lowest !== undefined && lowest < c.price! ? `, not below ${naira(lowest)}` : ', no bargaining'}. Add its picture on the dashboard.`, later: () => tellWaiting(shop.id) };
    }
    case 'remove_item':
      await q('update items set removed_at = now() where id = $1', [item!.id]);
      return { line: `${item!.name} is out of your shop${where}.` };
    case 'answer':
      await q('update lessons set answer = $2 where id = $1', [lesson!.id, c.text!.trim().slice(0, 600)]);
      return { line: `I am telling the buyer, and I will remember it: “${c.text!.trim()}”`, later: () => passOn(shop.id, lesson!.id) };
    case 'fact':
      await q('insert into lessons (shop_id, question, answer) values ($1, $2, $3)', [shop.id, c.question!.trim().slice(0, 200), c.text!.trim().slice(0, 600)]);
      return { line: `I will tell buyers${where}: “${c.text!.trim()}”` };
    case 'area': {
      const lowest = priceOf(c.lowest) ?? null;
      const down = (low: number | null, charge: number) => (low !== null && low < charge ? ` With a chance, it is ${naira(low)}.` : '');
      if (!area) {
        const [made] = await q<{ id: string }>('insert into delivery_areas (shop_id, area, charge, lowest, takes) values ($1, $2, $3, $4, $5) returning id', [shop.id, c.name!.trim().slice(0, 60), c.number, lowest, (c.takes ?? '').slice(0, 80)]);
        return { line: `Delivery to ${c.name!.trim()}${where} is ${naira(c.number!)}${c.takes ? `, ${c.takes}` : ''}.${down(lowest, c.number!)}`, later: () => tellNewArea(shop.id, made.id) };
      }
      const [now] = await q<{ area: string; charge: number; lowest: number | null; takes: string }>(
        `update delivery_areas set area = coalesce(nullif($2, ''), area), charge = coalesce($3, charge), takes = coalesce(nullif($4, ''), takes), lowest = least(coalesce($5, lowest), coalesce($3, charge))
         where id = $1 returning area, charge, lowest, takes`,
        [area.id, (c.name ?? '').trim().slice(0, 60), c.number ?? null, (c.takes ?? '').slice(0, 80), lowest]);
      return { line: `Delivery to ${now.area} is ${naira(now.charge)}${now.takes ? `, ${now.takes}` : ''}.${down(now.lowest, now.charge)}` };
    }
    case 'remove_area':
      await q('delete from delivery_areas where id = $1', [area!.id]);
      return { line: `I will not deliver to ${area!.area}${where} any more.` };
    case 'hold':
      await q('update shops set hold_money = $2 where id = $1', [shop.id, c.on]);
      return { line: c.on ? `Money${where} is now held until the goods arrive.` : `Money${where} is now paid out the same day.` };
    case 'open':
      await q('update shops set paused_at = case when $2 then null else coalesce(paused_at, now()) end where id = $1', [shop.id, c.on]);
      return { line: c.on ? `${shop.name} is open again.` : `${shop.name} is closed. Nobody can buy until you tell me to open it.` };
    case 'no_refund': {
      const later = await keepOrder(shop.id, order!.id, (c.text ?? '').slice(0, 300), q);
      if (!later) throw new Error('The order moved in the meantime');
      return { line: `Order ${order!.number} stays as it is, with no refund. I am telling ${who(order!)}.`, later };
    }
    case 'cancel': {
      const later = await cancelOrder(shop.id, order!.id, c.on!, (c.text ?? '').slice(0, 300), q);
      if (!later) throw new Error('The order moved in the meantime');
      return { line: `Order ${order!.number} for ${who(order!)} is cancelled, and I am telling them.${c.on ? ' The goods are back in stock.' : ''}`, later };
    }
    case 'order': {
      const later = await sendOn(shop.id, order!.id, c.to!, true, q);
      if (!later) throw new Error('The order moved in the meantime');
      return { line: `Order ${order!.number} for ${who(order!)} is ${c.to === 'on_the_way' ? 'on its way' : c.to}.${c.to === 'packed' && order!.area !== 'Pickup' && ['tg', 'try'].includes(order!.app ?? 'try') && order!.chat_id ? ' I am asking whether they can receive it. Keep the rider until I tell you.' : ''}`, later };
    }
    case 'refund': {
      const later = await refundOrder(shop.id, order!.id, (c.text ?? '').slice(0, 300), q);
      if (!later) throw new Error('The order moved in the meantime');
      return { line: `${naira(totalOf(order!))} goes back to ${who(order!)} for order ${order!.number}.`, later };
    }
  }
}

/** The question before a change that needs a second yes. The amounts come from the records, never from the model. */
function askFirst(v: OwnerView, c: Change) {
  const { item, order } = find(v, c);
  if (c.type === 'refund') return `send ${naira(refundOf(order!))} back to ${who(order!)} for order ${order!.number} (${order!.lines.map((l) => l.name + (l.size === 'one' ? '' : `, ${l.size}`)).join(' and ')})`;
  if (c.type === 'remove_item') return `take ${item!.name} out of your shop`;
  return c.type === 'price' ? `change ${item!.name} from ${naira(item!.price)} to ${naira(newPrice(item!.price, c))}` : `let buyers bargain ${item!.name} down to ${naira(newPrice(item!.lowest, c))}`;
}
/** Percentages are worked out when we ask, so the yes is for the price the owner saw. */
const settle = (v: OwnerView, c: Change): Change => {
  const { item } = find(v, c);
  return (c.type === 'price' || c.type === 'lowest') && item ? { ...c, how: 'set', number: newPrice(item[c.type], c) } : c;
};

/** Models like to say again what the app has just said. Kept only when it asks or answers something. */
const repeats = (more: string, did: string, asked: string) =>
  !more.includes('?') && !/\?|\b(who|how|what|when|which|where|wetin|report)\b/i.test(asked) && [...numbersIn(more)].every((n) => numbersIn(did).has(n) || n <= 1);

/** Saves everything one answer changes together with the message about it, or nothing at all. */
async function save(chat: ChatRow, v: OwnerView, changes: Change[], waiting: Change[], more: string, last: Message) {
  const later: Later[] = [];
  const id = await all(async (q) => {
    const lines: string[] = [];
    // A new price first, so a new lowest price that goes with it fits.
    for (const c of changes.toSorted((a, b) => Number(b.type === 'price') - Number(a.type === 'price'))) {
      const did = await apply(q, v, c);
      lines.push(did.line);
      if (did.later) later.push(did.later);
    }
    if (more && !(changes.length && repeats(more, lines.join(' '), last.body))) lines.push(more);
    // Nothing ends by itself, so an owner who says "this week" has to know that.
    if (!more.includes('text me') && lines.length && changes.some((c) => ['price', 'area'].includes(c.type)) && /\b(this (week|weekend|month)|today|tomorrow|for now|until|till|(just|only) for)\b/i.test(last.body)) lines.push('It stays like this until you text me to change it.');
    if (waiting.length) lines.push(`Should I ${waiting.map((c) => askFirst(v, c)).join(', and ')}? Reply YES and I will do it.`);
    const [m] = await q<{ id: string }>(`insert into owner_messages (owner_id, who, body, web) values ($1, 'ahia', $2, $3) returning id::text`, [chat.owner_id, lines.join('\n'), last.web]);
    await q('update owner_chats set answered_id = $2, pending = $3 where owner_id = $1',
      [chat.owner_id, last.id, waiting.length ? JSON.stringify({ changes: waiting.map((c) => settle(v, c)), message: m.id } satisfies Pending) : null]);
    return m.id;
  });
  await deliverToOwner(id);
  for (const work of later) await work().catch((e) => console.error('After a change:', e instanceof Error ? e.message : e));
}

async function answerOnce(chat: ChatRow, ask: AskOwner) {
  const talk = await run<Message>('select * from (select id::text as id, who, body, web from owner_messages where owner_id = $1 order by owner_messages.id desc limit 24) m order by m.id::bigint', [chat.owner_id]);
  const fresh = talk.filter((m) => m.who === 'owner' && BigInt(m.id) > BigInt(chat.answered_id));
  const last = fresh.at(-1);
  if (!last) return;
  const view = await lookAtShops(chat.owner_id, talk.map(({ who, body }) => ({ who, body })));
  if (!view.shops.length) return save(chat, view, [], [], 'Your shop is not open yet. Finish setting it up on the site first.', last);

  // A yes counts only when it answers the question itself: nothing else was said by us since, and nothing else by them.
  const asked = chat.pending;
  if (asked && talk.findLast((m) => m.who === 'ahia')?.id === asked.message && fresh.every((m) => saysYes(m.body))) {
    const wrong = asked.changes.map((c) => checkChange(view, c, true)).filter(Boolean);
    return wrong.length ? save(chat, view, [], [], `I did not do that, because something has changed since: ${wrong.join('; ')}.`, last) : save(chat, view, asked.changes, [], '', last);
  }

  const [{ n }] = await run<{ n: number }>(`select count(*)::int as n from owner_messages where owner_id = $1 and who = 'ahia' and at > now() - interval '1 day'`, [chat.owner_id]);
  if (n >= MOST_A_DAY) return save(chat, view, [], [], 'That is a lot of messages for one day. Use the dashboard until tomorrow.', last);

  const now = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(new Date());
  const prompt = ownerPrompt(view, now);
  let out = tidyOwner(await ask(prompt));
  let bad = checkOwner(view, out, prompt);
  if (bad.length) {
    out = tidyOwner(await ask(`${prompt}\n\nYour last answer was ${JSON.stringify(out)}\nIt cannot be used: ${bad.join('; ')}. Write a new answer that fixes this and keeps the rest. Nothing was changed and the owner never saw it.`));
    bad = checkOwner(view, out, prompt);
  }
  if (bad.length) return save(chat, view, [], [], 'I did not get that, so I changed nothing. Tell me again with the name and the number, such as “White sneakers are now 18k”.', last);
  const changes = out.changes ?? [];
  const waiting = changes.filter((c) => needsYes(view, c));
  // The report has the real figures. Anything the model adds beside it is a guess.
  const more = out.report ? await report(view.shops, out.report) : out.reply.trim();
  await save(chat, view, changes.filter((c) => !waiting.includes(c)), waiting, more, last);
}

/** Answers whatever the owner has written. Two calls at once never answer twice, because only one of them gets the chat. */
export async function answerOwner(ownerId: string, { ask = askForOwner, pause = 1200 }: OwnerTools = {}) {
  for (;;) {
    const [mine] = await run(`update owner_chats set busy_until = now() + interval '3 minutes' where owner_id = $1 and (busy_until is null or busy_until < now()) returning owner_id`, [ownerId]);
    if (!mine) return;
    try {
      await new Promise((r) => setTimeout(r, pause));
      const [chat] = await run<ChatRow>('select owner_id, telegram, answered_id::text, pending from owner_chats where owner_id = $1', [ownerId]);
      await answerOnce(chat, ask);
    } catch (e) {
      console.error('Could not answer the owner:', e instanceof Error ? e.message : e);
      const [last] = await run<{ id: string; web: boolean }>(`select id::text, web from owner_messages where owner_id = $1 and who = 'owner' order by owner_messages.id desc limit 1`, [ownerId]);
      await run('update owner_chats set answered_id = $2, pending = null where owner_id = $1', [ownerId, last.id]);
      await sayToOwner(ownerId, 'I could not do that just now, and nothing was changed. Please send it again in a minute.', last.web);
    } finally {
      await run('update owner_chats set busy_until = null where owner_id = $1', [ownerId]);
    }
    const [more] = await run(`select 1 from owner_messages m join owner_chats c on c.owner_id = m.owner_id where c.owner_id = $1 and m.id > c.answered_id and m.who = 'owner' limit 1`, [ownerId]);
    if (!more) return;
  }
}
