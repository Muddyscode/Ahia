/**
 * Saves a card on Bachs' real test side and pays the next order with a yes in the chat. No model is needed, and no money moves.
 *   npm run live:card
 * Needs BACHS_SECRET_KEY, a sandbox key that may create and view payments and read the account's settings.
 * Prints OK or NO for each thing that so far was only tried against a stand-in.
 */
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

process.env.AHIA_TEST = '1';
process.env.AHIA_TEST_DATA = mkdtempSync(path.join(tmpdir(), 'ahia-live-card-'));
process.env.BACHS_SECRET_KEY ||= 'added-by-the-network';
process.env.TELEGRAM_BOT_TOKEN = 'stand-in';
if (process.env.BACHS_SECRET_KEY.startsWith('sk_live_')) throw new Error('Never run this with a live key');
let id = 0;
const telegram = createServer((req, res) => {
  let raw = '';
  req.on('data', (b) => (raw += b)).on('end', () => {
    const m = JSON.parse(raw) as { text?: string; reply_markup?: { inline_keyboard: { text: string }[][] } };
    if (m.text) console.log(`\nAHIA:  ${m.text.replaceAll('\n', '\n       ')}`);
    for (const [b] of m.reply_markup?.inline_keyboard ?? []) console.log(`       [ ${b.text} ]`);
    res.end(JSON.stringify({ ok: true, result: { message_id: ++id } }));
  });
});
await new Promise<void>((r) => telegram.listen(0, '127.0.0.1', r));
process.env.TELEGRAM_API = `http://127.0.0.1:${(telegram.address() as AddressInfo).port}`;

const { all, run } = await import('../lib/db');
const { answer } = await import('../lib/agent/answer');
const { findPayments } = await import('../lib/find-payments');
const { openOrder } = await import('../lib/payments');
const { deliver } = await import('../lib/send');
const tools = { pause: 0, ask: async () => ({ reply: 'Your payment is confirmed, thank you!' }) };

const [o] = await run<{ id: string }>(`insert into owners (phone) values ('live') returning id`);
const [s] = await run<{ id: string }>(`insert into shops (owner_id, slug, name, opened_at) values ($1, 'live', 'Stitch & Sole', now()) returning id`, [o.id]);
const [i] = await run<{ id: string }>(`insert into items (shop_id, name, price, lowest) values ($1, 'White low-top sneakers', 20000, 18000) returning id`, [s.id]);
await run(`insert into stock values ($1, '43', 0, 50)`, [i.id]);

const results: string[] = [];
const see = (what: string, ok: boolean) => { results.push(`${ok ? 'OK' : 'NO'}  ${what}`); return ok; };
async function sell(chat: string) {
  const order = await all((q) => openOrder(q, { shopId: s.id, chatId: chat, buyer: 'Bisi', phone: '08030001111', area: 'Yaba', address: '5 Allen Avenue', courier: '', delivery: 2500, gift: false, note: '', lines: [{ itemId: i.id, size: '43', quantity: 1, price: 20000 }], test: true }));
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body, order_id) values ($1, 'agent', 'All set.', $2) returning id::text`, [chat, order]);
  await deliver(m.id);
  return order;
}
const statusOf = async (order: string) => (await run<{ status: string }>('select status from orders where id = $1', [order]))[0].status;
async function wait(done: () => Promise<boolean>) {
  for (let k = 0; k < 12 && !(await done()); k++) { await new Promise((r) => setTimeout(r, 4500)); await findPayments(tools); }
  return done();
}
async function payOnPage(url: string, card: string) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await page.route('**/api/geo-country', (r) => r.fulfill({ json: { country: 'NG' } }));
  await page.goto(url);
  await page.getByPlaceholder('1234 1234 1234 1234').or(page.getByText('Card', { exact: true })).first().waitFor();
  if (!(await page.getByPlaceholder('1234 1234 1234 1234').isVisible())) await page.getByText('Card', { exact: true }).first().click();
  console.log(`\nBACHS PAGE says about saving: ${(await page.locator('body').innerText()).split('\n').filter((l) => /sav|future|later/i.test(l)).join(' | ') || 'nothing'}`);
  await page.getByPlaceholder('1234 1234 1234 1234').pressSequentially(card);
  await page.getByPlaceholder('MM / YY').pressSequentially('1230');
  await page.getByPlaceholder('CVC').pressSequentially('123');
  await page.getByRole('button', { name: /^pay/i }).click();
  await page.getByText(/Payment successful|Declined by your bank/).first().waitFor({ timeout: 40_000 });
  await browser.close();
}

for (const [n, [card, works]] of ([['4242424242424242', true], ['4000000000000341', false]] as const).entries()) {
  console.log(`\n===== A card that ${works ? 'works later' : 'the bank refuses later'}`);
  const [c] = await run<{ id: string }>(`insert into chats (shop_id, app, app_user, buyer) values ($1, 'tg', $2, 'Bisi') returning id`, [s.id, String(n + 1)]);
  const first = await sell(c.id);
  const [k] = await run<{ url: string }>(`select url from checkouts where order_id = $1 and way = 'save'`, [first]);
  if (!see('the buyer is offered to save the card', Boolean(k?.url))) break;
  await payOnPage(k.url, card);
  see('the first order is paid', await wait(async () => (await statusOf(first)) === 'paid'));
  const [kept] = await run<{ last4: string; brand: string }>('select brand, last4 from saved_cards where chat_id = $1', [c.id]);
  if (!see(`the card is kept and named (${kept?.brand} ${kept?.last4})`, kept?.last4 === card.slice(-4))) continue;
  const second = await sell(c.id);
  console.log('\nBUYER: yes');
  await run(`insert into messages (chat_id, who, body, outside_id) values ($1, 'buyer', 'yes', $2)`, [c.id, String(++id)]);
  const started = Date.now();
  await answer(c.id, tools);
  const over = async () => (await run(`select 1 from checkouts where order_id = $1 and way = 'card' and over_at is not null`, [second])).length > 0;
  if (works) {
    see('a yes pays the next order', await wait(async () => (await statusOf(second)) === 'paid'));
    const [p] = await run<{ amount: number; price: number }>(`select amount, price from checkouts where order_id = $1 and way = 'card'`, [second]);
    see(`the bank took what the buyer said yes to (${p?.amount} of ${p?.price})`, p?.amount === p?.price);
  } else {
    see('a refusal is seen', await wait(over));
    see('the order stays unpaid, with the other ways to pay', (await statusOf(second)) === 'waiting');
  }
  console.log(`(${Math.round((Date.now() - started) / 100) / 10} seconds)`);
}
console.log(`\n${results.join('\n')}`);
telegram.close();
process.exit(results.some((r) => r.startsWith('NO')) ? 1 : 0);
