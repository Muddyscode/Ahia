import { notFound } from 'next/navigation';
import { Facts, Title } from '@/components/admin/parts';
import { Empty, orderTotal, StatusTag } from '@/components/dash/parts';
import { allShops, requireAdmin } from '@/lib/admin';
import { naira } from '@/lib/money';
import { ordersOf } from '@/lib/shop-data';
import { changeShop } from '../../actions';

export default async function OneShop({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [shop] = /^[0-9a-f-]{36}$/.test(id) ? await allShops(id) : [];
  if (!shop) notFound();
  const orders = (await ordersOf(shop.id)).slice(0, 10);
  const days = Math.max(1, Math.ceil((Date.now() - +shop.opened_at!) / 86_400_000));
  const switches: [string, string, string, boolean][] = [
    ['check', 'Owner is checked', 'You have confirmed who they are, and the bank name matches.', Boolean(shop.checked_at)],
    ['hold', 'Hold their money until delivery', 'For this shop only. The owner sees that Ahia set it.', shop.ahia_holds_money],
    ['stop', 'Stop new orders', 'Buyers are told the shop is closed. The owner cannot undo it.', Boolean(shop.stopped_at)],
  ];
  return (
    <>
      <Title sub={`${[shop.sells.join(', '), shop.place].filter(Boolean).join('. ')}. Day ${days} on Ahia.`}>{shop.name}</Title>
      <Facts facts={[
        ['This week', naira(shop.week), `${shop.week_orders} ${shop.week_orders === 1 ? 'order' : 'orders'}`],
        ['Refunds', String(shop.refunds), 'asked or given this week'],
        ['Owner check', shop.checked_at ? 'Checked' : 'Not yet', shop.phone],
        ['Paid into', shop.bank_name, `ends ${shop.bank_number.slice(-4)}, ${shop.bank_holder}`],
      ]} />
      <div className="cols">
        <section className="card">
          <h2>What you can do</h2>
          {switches.map(([which, name, note, on]) => (
            <form action={changeShop} className="row" key={which}>
              <input type="hidden" name="id" value={shop.id} /><input type="hidden" name="which" value={which} />
              <span className="grow"><b>{name}</b><span className="muted">{note}</span></span><button className="switch" role="switch" aria-checked={on} aria-label={name} />
            </form>
          ))}
          <a className="btn soft" style={{ marginTop: 12 }} href={`/shop/${shop.slug}`}>See the shop page</a>
        </section>
        <section className="card">
          <h2>Latest orders</h2>
          {orders.map((o) => <div className="row" key={o.id}><span className="grow"><b>{naira(orderTotal(o))}</b><span className="muted">Order {o.number}</span></span><StatusTag status={o.status} /></div>)}
          {!orders.length && <Empty>No orders yet.</Empty>}
        </section>
      </div>
    </>
  );
}
