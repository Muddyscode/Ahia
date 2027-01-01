/**
 * Opens every page of the site on a small phone, with a real browser, after `next build`.
 * A new page is found by itself. A page with [something] in its address has to be reachable through a link.
 */
import { spawn } from 'node:child_process';
import { globSync, mkdtempSync } from 'node:fs';
import { createServer as createSite } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';

/** The narrowest phones still in common use in Nigeria. */
const PHONE = { width: 360, height: 740 };
const NUMBER = '08035550142';

const port = await new Promise<number>((r) => {
  const s = createServer().listen(0, () => { const at = s.address() as AddressInfo; s.close(() => r(at.port)); });
});
const site = `http://localhost:${port}`;
/** Stands in for Google: sells one pair to whoever writes, so there is a payment page to look at. */
const google = createSite((req, res) => {
  let asked = '';
  req.on('data', (b) => (asked += b)).on('end', () => {
    const id = /- ([0-9a-f]{8}): White sneakers/.exec(asked)?.[1];
    const order = { items: [{ id, option: '43', qty: 1, unit_price: 20000 }], area: 'Lagos mainland, Ikeja and Surulere', address: '5 Allen Avenue', phone: '08030001111' };
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'That is ₦22,500 delivered.', order, send_payment: true }) }] } }] }));
  });
});
await new Promise<void>((r) => google.listen(0, '127.0.0.1', r));

/** Stands in for Bachs: an account to transfer to and a page, which is paid as soon as the browser has opened it. */
const sessions = new Map<string, Record<string, unknown>>();
const bachs = createSite((req, res) => {
  let raw = '';
  req.on('data', (b) => (raw += b)).on('end', () => {
    const id = req.url!.split('/')[3] ?? '';
    if (req.url!.endsWith('/confirm')) return res.end(JSON.stringify({ next_step: { bank_account: { bank_name: 'Test Bank', account_number: '3822402160', account_name: 'Ahia' } } }));
    if (req.method === 'GET') return res.end(JSON.stringify(sessions.get(id) ?? { payment_methods: [{ id: 'NGN_CARD' }] }));
    const { reference, pricing } = JSON.parse(raw) as { reference: string; pricing: { amount: string; currency: string } };
    const made = { checkout_id: `chk_${sessions.size}`, checkout_url: `https://checkout.example/chk_${sessions.size}`, status: 'open', reference, ...pricing };
    sessions.set(made.checkout_id, made);
    res.end(JSON.stringify(made));
  });
});
await new Promise<void>((r) => bachs.listen(0, '127.0.0.1', r));

const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], {
  stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, AHIA_TEST: '1', SITE_URL: site, AHIA_TEST_DATA: mkdtempSync(path.join(tmpdir(), 'ahia-screens-')), ADMIN_PHONES: '+2348035550142', DATABASE_URL: '', TELEGRAM_BOT_TOKEN: '', BACHS_SECRET_KEY: 'sk_sandbox_fake', BACHS_API: `http://127.0.0.1:${(bachs.address() as AddressInfo).port}`, GEMINI_API_KEY: 'fake', GEMINI_API: `http://127.0.0.1:${(google.address() as AddressInfo).port}` },
});

const bad: string[] = [];
const browser = await chromium.launch({ channel: process.env.SCREENS_BROWSER });
const page = await (await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })).newPage();
page.setDefaultTimeout(15_000);
page.on('pageerror', (e) => bad.push(`${page.url()}: ${e.message}`));
page.on('response', (r) => { if (r.status() >= 500) bad.push(`${r.url()} answered ${r.status()}`); });

/** Text and controls that stick out of the phone. The page hides what sticks out, so its own width does not show this. */
const sticksOut = (p: Page) => p.evaluate(() => {
  const out: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('h1, h2, h3, p, a, button, input, select, textarea, label, b, td')) {
    const box = el.getBoundingClientRect();
    if (box.width === 0 || (box.left >= -1 && box.right <= innerWidth + 1) || el.closest('[aria-hidden="true"], [inert], [role="img"]')) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    // A row made to be swiped sideways may be wider.
    let up = el.parentElement;
    while (up && !['auto', 'scroll'].includes(getComputedStyle(up).overflowX)) up = up.parentElement;
    if (!up) out.push(`<${el.tagName.toLowerCase()}> “${(el.innerText || el.getAttribute('name') || '').trim().slice(0, 40)}” from ${Math.round(box.left)} to ${Math.round(box.right)}`);
  }
  return out.slice(0, 3);
});
/** It has to feel like the real thing, so no page may talk about tests or pretending. */
const NOT_REAL = /\b(tests?|testing|pretend\w*|sandbox|no (real )?money moves)\b/i;
const look = async (name: string, page_ = page) => {
  if (process.env.SHOTS && /checkout|delivery|orders\//.test(name)) { await page_.waitForTimeout(700); await page_.screenshot({ path: `${process.env.SHOTS}/${name.replace(/[^a-z]+/gi, '-')}.png`, fullPage: true }); }
  const found = NOT_REAL.exec((await page_.innerText('body')).replaceAll('Test Bank', ''))?.[0];
  if (found) bad.push(`${name} says “${found}”. Buyers and sellers should not be told that this is a test.`);
  for (const what of await sticksOut(page_)) bad.push(`${name} does not fit a phone ${PHONE.width} wide: ${what}`);
};

/** Every page, as /dashboard/orders/[id]. */
const pages = globSync('app/**/page.tsx').map((f) => `/${path.dirname(path.relative('app', f)).replace(/^\.$/, '')}`).sort();
const matches = (route: string, at: string) => new RegExp(`^${route.replace(/\[[^\]]+\]/g, '[^/]+')}$`).test(at);

try {
  for (let i = 0; ; i++) {
    if (await fetch(site).then((r) => r.ok, () => false)) break;
    if (i > 60) throw new Error('The site did not start. Run next build first.');
    await new Promise((r) => setTimeout(r, 500));
  }

  /* The landing page, as Michael asked for it. */
  await page.goto(site);
  const landing = await page.evaluate(() => ({ text: document.body.innerText, hero: document.querySelector('.hero')?.textContent ?? '' }));
  if (/\b\d+(\.\d+)?\s?%/.test(landing.text)) bad.push('The landing page shows a percentage. Michael took the fee section out; the fee belongs in the shop setup.');
  if (/whatsapp|telegram|instagram|tiktok/i.test(landing.hero)) bad.push('The chat apps are inside the hero. Michael wants them in a section of their own, with its own animation.');

  /* A shop is opened the way a seller does it, so each of those steps is looked at too. */
  await page.goto(`${site}/open`);
  await look('/open');
  await page.fill('input[type=tel]', NUMBER);
  await page.click('text=Send the code');
  await page.fill('.code', (await page.textContent('p.card b')) ?? '');
  await page.click('text=Continue');
  await page.fill('[name=name]', 'Ada Shoes');
  await look('/open, name');
  await page.click('text=Clothes and shoes');
  await page.fill('[name=place]', 'Yaba');
  await page.click('text=Continue');
  await page.fill('[name=price]', '20000');
  await page.fill('[name=name]', 'White sneakers');
  await page.fill('[name=sizes]', '43:9');
  await look('/open, goods');
  await page.click('text=Add this item');
  await page.waitForSelector('.row');
  await page.click('text=Continue');
  await page.waitForSelector('[name^=lowest]');
  await look('/open, prices');
  await page.click('text=Continue');
  await page.click('text=Polished');
  await look('/open, voice');
  await page.click('text=Continue');
  await page.waitForSelector('[name=handle]');
  await page.click('text=Telegram');
  await page.fill('[name=handle]', '@adashoes');
  await look('/open, chat app');
  await page.click('text=Continue');
  await page.fill('[name=bank]', 'GTB');
  await page.fill('[name=number]', '0123456789');
  await page.fill('[name=holder]', 'Ada');
  await look('/open, money');
  await page.click('text=Open my shop');
  await page.waitForURL('**/dashboard?new=1');

  /* Something on every screen: a rider, an area, two sales, and a refund to decide. */
  await page.goto(`${site}/dashboard/delivery`);
  await page.fill('[name=name]', 'Kunle');
  await page.click('text=Add rider');
  await page.waitForSelector('[name=rider] option:text("Kunle")', { state: 'attached' });
  await page.fill('form:has(button:text("Add it")) [name=area]', 'Lagos mainland, Ikeja and Surulere');
  await page.fill('[name=charge]', '2500');
  await page.fill('[name=takes]', 'Same day if paid before 2pm, otherwise next day');
  await page.click('text=Add it');
  await page.waitForSelector('.row:has-text("Lagos mainland")');
  for (let i = 0; i < 2; i++) {
    await page.goto(`${site}/dashboard`);
    await page.click('button:text("Send me a buyer")');
    await page.waitForSelector('text=just bought');
  }
  await page.goto(`${site}/dashboard/orders`);
  await page.locator('.row.link').first().click();
  await page.fill('[name=reason]', 'The wrong size came and it is too small for me');
  await page.click('text=Start a refund');
  await page.waitForLoadState('networkidle');
  await page.goto(`${site}/dashboard/refunds`);
  await page.waitForSelector('text=too small for me');

  await page.goto(`${site}/dashboard/try`);
  await page.fill('[name=body]', 'One pair of 43 to 5 Allen Avenue, 08030001111');
  await page.keyboard.press('Enter');

  /* The goods are in the chat. Delivery and the money are on a page of their own, which hears about the payment by itself. */
  await page.waitForSelector('.to-pay >> text=Check out');
  await look('/dashboard/try, with a checkout');
  const opens = page.context().waitForEvent('page');
  await page.click('.to-pay >> text=Check out');
  const out = await opens;
  out.on('pageerror', (e) => bad.push(`${out.url()}: ${e.message}`));
  await out.waitForSelector('text=Deliver it to me');
  await look('/checkout, delivery', out);
  const onoff = out.locator('.onoff');
  if (await onoff.count()) {
    await onoff.click();
    await out.waitForSelector('text=Where will you pick it up?');
    await look('/checkout, pickup', out);
    await onoff.click();
  }
  await out.selectOption('select', { label: 'Ikeja' });
  await look('/checkout, with a place', out);
  await out.click('button:has-text("Pay ₦22,500")');
  await out.waitForSelector('text=₦22,843');
  await look('/checkout, with a payment to make', out);
  await out.context().route('https://checkout.example/**', (r) => {
    const id = r.request().url().split('/').at(-1)!;
    sessions.set(id, { ...sessions.get(id), status: 'completed', payment_status: 'succeeded', charge: { payment_id: 'pay_1', status: 'succeeded', payment_method: 'NGN_CARD', currency: 'NGN', amount: '22500.00', amount_paid: '22500.00', fees: { amount: '450.00' }, merchant_bears_cost: true } });
    return r.fulfill({ contentType: 'text/html', body: 'Paid' });
  });
  const beside = out.context().waitForEvent('page');
  await out.click('a:has-text("Card, OPay or another way")');
  // Closed too soon, the page never loads and nothing is paid.
  const other = await beside;
  await other.waitForSelector('text=Paid');
  await other.close();
  await out.waitForSelector('text=Paid ₦22,500');
  await look('/checkout, paid', out);
  const checkout = new URL(out.url()).pathname;
  await out.close();
  await page.waitForSelector('text=Bachs confirmed ₦22,500');
  await page.waitForSelector('.to-pay', { state: 'detached' });

  /* Every page without a [part], then whatever they link to. */
  const queue = [...pages.filter((r) => !r.includes('[')), '/shop/ziva-wears', checkout];
  const seen = new Set<string>();
  const covered = new Set<string>();
  for (let at = queue.shift(); at; at = queue.shift()) {
    const route = pages.find((r) => r === at) ?? pages.find((r) => matches(r, at!));
    // One page of each kind is enough.
    if (seen.has(at) || !route || (covered.has(route) && route.includes('['))) continue;
    seen.add(at);
    covered.add(route);
    await page.goto(site + at);
    await page.waitForTimeout(250);
    await look(at);
    queue.push(...await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')].map((a) => new URL(a.href).pathname)));
  }
  for (const r of pages) if (!covered.has(r)) bad.push(`${r} was never opened. Link to it from another page, or make something in checks/screens.mts that links to it.`);
  console.log(`Opened ${covered.size} of ${pages.length} pages.`);
} catch (e) {
  bad.push(`${page.url()}: ${e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : e}`);
} finally {
  await browser.close();
  server.kill();
  google.close();
  bachs.close();
}
if (bad.length) {
  console.error([...new Set(bad)].map((b) => `- ${b}`).join('\n'));
  process.exit(1);
}
console.log('Every page fits a small phone, with no errors.');
