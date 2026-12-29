/**
 * Plays sales on Bachs' real test side with Google's real model, and prints what a buyer on Telegram gets.
 *   npm run live:pay
 * Needs BACHS_SECRET_KEY (a sandbox key) and GEMINI_API_KEY. No money moves. A transfer in the sandbox is paid by itself after a few seconds.
 */
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

process.env.AHIA_TEST = '1';
process.env.AHIA_TEST_DATA = mkdtempSync(path.join(tmpdir(), 'ahia-live-pay-'));
process.env.GEMINI_API_KEY ||= 'added-by-the-network';
process.env.BACHS_SECRET_KEY ||= 'added-by-the-network';
process.env.TELEGRAM_BOT_TOKEN = 'stand-in';
if (process.env.BACHS_SECRET_KEY.startsWith('sk_live_')) throw new Error('Never run this with a live key');
type Sent = { text?: string; reply_markup?: { inline_keyboard: { text: string; web_app?: { url: string }; copy_text?: { text: string } }[][] } };
const telegram = createServer((req, res) => {
  let raw = '';
  req.on('data', (b) => (raw += b)).on('end', () => {
    const m = JSON.parse(raw) as Sent;
    if (m.text) console.log(`\nAHIA:  ${m.text.replaceAll('\n', '\n       ')}`);
    for (const [b] of m.reply_markup?.inline_keyboard ?? []) console.log(`       [ ${b.text} ]  ${b.web_app?.url ?? ''}`);
    res.end('{"ok":true,"result":{}}');
  });
});
await new Promise<void>((r) => telegram.listen(0, '127.0.0.1', r));
process.env.TELEGRAM_API = `http://127.0.0.1:${(telegram.address() as AddressInfo).port}`;

const { run } = await import('../lib/db');
const { answer } = await import('../lib/agent/answer');
const { findPayments } = await import('../lib/find-payments');

const [o] = await run<{ id: string }>(`insert into owners (phone) values ('live') returning id`);
const [s] = await run<{ id: string }>(`insert into shops (owner_id, slug, name, sells, place, elsewhere, opened_at) values ($1, 'live', 'Stitch & Sole', '{Clothes and shoes}', 'Surulere, Lagos', 'We do not ship outside Nigeria.', now()) returning id`, [o.id]);
const [i] = await run<{ id: string }>(`insert into items (shop_id, name, about, price, lowest) values ($1, 'White low-top sneakers', 'unisex, rubber sole', 20000, 18000) returning id`, [s.id]);
for (const [n, size] of ['41', '42', '43', '44'].entries()) await run('insert into stock values ($1, $2, $3, 3)', [i.id, size, n]);
await run(`insert into delivery_areas (shop_id, area, courier, charge, takes) values ($1, 'Lagos mainland', 'Kunle', 2500, 'next day')`, [s.id]);

const CHATS: [name: string, lines: string[]][] = [
  ['No size, then a size, then another size after paying', ['hi, you get white sneakers?', 'ok I want one. 5 Allen Avenue Ikeja, 08030001111', '43', 'WAIT', 'ah sorry, please make it 44 instead']],
  ['A declined card, then a good one, and the transfer came in too', ['white sneakers size 41 to 3 Adeniran Ogunsanya, Surulere. 08033334444', 'CARD 4000000000000002', 'CARD 4242424242424242', 'WAIT']],
  ['Changes the size before paying', ['white sneakers size 42, deliver to 12 Bode Thomas Surulere, 08022223333', 'sorry i meant 43', 'and the number is 08022223344', 'WAIT', 'can i pay with opay next time?']],
];
/** Pays on Bachs' own page, as a buyer in Nigeria would. */
async function payByCard(url: string, card: string) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await page.route('**/api/geo-country', (r) => r.fulfill({ json: { country: 'NG' } }));
  await page.goto(url);
  await page.getByText('Card', { exact: true }).first().click();
  await page.getByPlaceholder('1234 1234 1234 1234').pressSequentially(card);
  await page.getByPlaceholder('MM / YY').pressSequentially('1230');
  await page.getByPlaceholder('CVC').pressSequentially('123');
  await page.getByRole('button', { name: /^pay/i }).click();
  const said = page.getByText(/Payment successful|Declined by your bank/).first();
  await said.waitFor({ timeout: 40_000 });
  console.log(`\nBACHS PAGE, card ending ${card.slice(-4)}: ${await said.innerText()}`);
  await browser.close();
}

for (const [n, [name, lines]] of CHATS.entries()) {
  console.log(`\n===== ${name}`);
  const [c] = await run<{ id: string }>(`insert into chats (shop_id, app, app_user, buyer) values ($1, 'tg', $2, 'Bisi') returning id`, [s.id, String(n + 1)]);
  for (const line of lines) {
    if (line.startsWith('CARD ')) {
      const [k] = await run<{ url: string }>(`select k.url from checkouts k join orders o on o.id = k.order_id where o.chat_id = $1 and k.way = 'page' order by o.number desc limit 1`, [c.id]);
      await payByCard(k.url, line.slice(5));
      continue;
    }
    if (line === 'WAIT') {
      for (let k = 0; k < 5; k++) {
        await new Promise((r) => setTimeout(r, 5000));
        await findPayments({ pause: 0 });
      }
      continue;
    }
    console.log(`\nBUYER: ${line}`);
    await run(`insert into messages (chat_id, who, body) values ($1, 'buyer', $2)`, [c.id, line]);
    await answer(c.id, { pause: 0 });
  }
  console.log('\nRECORDS:', JSON.stringify(await run(
    `select o.number, o.status, l.size, o.goods_total + o.delivery as total, o.payment_charge, o.address, o.phone, o.area,
       (select json_agg(json_build_object('way', k.way, 'paid', k.paid_at is not null, 'method', k.method, 'twice', k.twice, 'refund', k.refund_id)) from checkouts k where k.order_id = o.id) as checkouts
     from orders o join order_lines l on l.order_id = o.id where o.chat_id = $1 order by o.number`, [c.id]), null, 1));
}
telegram.close();
process.exit(0);
