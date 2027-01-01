import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ahiaFee, readMoney, toTransfer } from '../lib/money';
import { readPhone } from '../lib/phone';

process.env.AHIA_TEST = '1';
process.env.AHIA_TEST_DATA = mkdtempSync(path.join(tmpdir(), 'ahia-'));

test('the fee is 2%, at least ₦100 and at most ₦5,000', () => {
  assert.deepEqual([3_000, 20_000, 400_000].map(ahiaFee), [100, 400, 5_000]);
});
test('a transfer covers the price and Bachs\' part of it, in whole naira and with at most one to spare', () => {
  assert.deepEqual([22_500, 131_333, 500_000].map(toTransfer), [22_843, 133_333, 502_000]);
  for (let price = 100; price < 300_000; price += 37) {
    const left = toTransfer(price) - Math.min(2_000, toTransfer(price) * 0.015) - price;
    assert.ok(left >= -1e-6 && left < 1, `${price} leaves ${left}`);
  }
});
test('prices and phone numbers are read the way people type them', () => {
  assert.deepEqual(['20,000', '₦20000', '18.5k', '20k', '', 'free', '-5', '1.5'].map(readMoney), [20000, 20000, 18500, 20000, null, null, null, null]);
  for (const p of ['0803 555 0142', '803 555 0142', '+234 803 555 0142', '2348035550142', '+234 0803 555 0142']) assert.equal(readPhone(p), '+2348035550142');
  for (const p of ['0803 555', '01 234 5678', '']) assert.equal(readPhone(p), null);
});

async function shopWithOneLeft() {
  const { run } = await import('../lib/db');
  const [o] = await run<{ id: string }>('insert into owners (phone) values ($1) returning id', ['+234' + Math.random()]);
  const [s] = await run<{ id: string }>('insert into shops (owner_id, slug, name) values ($1, $2, $3) returning id', [o.id, 's' + Math.random(), 'Test']);
  const [i] = await run<{ id: string }>('insert into items (shop_id, name, price, lowest) values ($1, $2, 20000, 18500) returning id', [s.id, 'Sneakers']);
  await run(`insert into stock values ($1, '43', 0, 1)`, [i.id]);
  const sale = { buyer: 'Bisi', phone: '', address: '', app: 'wa' as const, appUser: 'b', gift: false, itemId: i.id, size: '43', quantity: 1, price: 19000, area: { id: '', area: 'Lekki', courier: 'Musa', charge: 2500, lowest: null, takes: '' }, test: true };
  return { shop: s.id, sale };
}

test('two buyers cannot both get the last one', async () => {
  const { recordPaidSale, ordersOf, itemsOf, leftOf } = await import('../lib/shop-data');
  const { shop, sale } = await shopWithOneLeft();
  const got = await Promise.all([recordPaidSale(shop, sale, []), recordPaidSale(shop, { ...sale, appUser: 'c' }, [])]);
  assert.equal(got.filter(Boolean).length, 1);
  const [order] = await ordersOf(shop);
  assert.deepEqual([order.goods_total, order.delivery, order.ahia_fee, order.payment_charge], [19000, 2500, 380, 0]);
  assert.equal(leftOf((await itemsOf(shop))[0]), 0);
});
test('a sale below the lowest price changes nothing', async () => {
  const { recordPaidSale, ordersOf, itemsOf, leftOf } = await import('../lib/shop-data');
  const { shop, sale } = await shopWithOneLeft();
  await assert.rejects(recordPaidSale(shop, { ...sale, price: 18000 }, []));
  assert.equal((await ordersOf(shop)).length, 0);
  assert.equal(leftOf((await itemsOf(shop))[0]), 1);
});
test('orders move one step at a time, and only for their own shop', async () => {
  const { moveOrder, recordPaidSale } = await import('../lib/shop-data');
  const { shop, sale } = await shopWithOneLeft();
  const other = await shopWithOneLeft();
  const id = (await recordPaidSale(shop, sale, []))!;
  assert.equal(await moveOrder(other.shop, id, 'packed'), false);
  assert.equal(await moveOrder(shop, id, 'delivered'), false);
  assert.equal(await moveOrder(shop, id, 'refunded'), false, 'a refund has to be asked for first');
  for (const s of ['packed', 'on_the_way', 'delivered', 'refund_asked', 'refunded'] as const) assert.equal(await moveOrder(shop, id, s), true, s);
  assert.equal(await moveOrder(shop, id, 'refunded'), false, 'money cannot go back twice');
});
test('another shop cannot sell this shop\'s goods', async () => {
  const { recordPaidSale } = await import('../lib/shop-data');
  const { sale } = await shopWithOneLeft();
  const other = await shopWithOneLeft();
  assert.equal(await recordPaidSale(other.shop, sale, []), null);
});
