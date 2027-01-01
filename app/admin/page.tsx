import Link from 'next/link';
import { Facts, ShopLine, Title } from '@/components/admin/parts';
import { Bars, Empty } from '@/components/dash/parts';
import { Icon } from '@/components/icons';
import { allShops, marketToday, requireAdmin } from '@/lib/admin';
import { planCounts } from '@/lib/chances';
import { PLAN } from '@/lib/delivery';
import { naira } from '@/lib/money';

export default async function Overview() {
  await requireAdmin();
  const [m, shops, plans] = await Promise.all([marketToday(), allShops(), planCounts()]);
  const checks = shops.filter((s) => !s.checked_at).length;
  const refunds = shops.filter((s) => s.refunds > 1 && s.refunds > s.week_orders * 0.1);
  return (
    <>
      <Title sub="Everything sold through Ahia.">Today in the market</Title>
      <Facts facts={[
        ['Sold today', naira(m.sold), `${m.orders} ${m.orders === 1 ? 'order' : 'orders'}`],
        ['Our share', naira(m.fee), 'after limits'],
        ['Payment charge', naira(m.charge), 'goes to Bachs'],
        ['Shops selling', String(m.selling), `of ${shops.length} open`],
      ]} />
      <div className="cols">
        <section className="card c7"><h2>Last 7 days</h2><Bars values={m.days.map((d) => ({ name: d.day, value: d.sold }))} from={m.days[0].day} to="Today" label="Sales for each of the last 7 days" /></section>
        <section className="card c5">
          <h2>Needs you</h2>
          {checks > 0 && <Link className="row link" href="/admin/checks"><Icon name="shield" /><span className="grow"><b>{checks} {checks === 1 ? 'shop' : 'shops'} to check</b><span className="muted">Is the owner who they say?</span></span><Icon name="arrow" /></Link>}
          {refunds.map((s) => <Link className="row link" key={s.id} href={`/admin/shops/${s.id}`}><Icon name="back" /><span className="grow"><b>{s.name}</b><span className="muted">{s.refunds} refunds this week</span></span><Icon name="arrow" /></Link>)}
          {!checks && !refunds.length && <Empty>Nothing right now.</Empty>}
        </section>
      </div>
      <section className="card">
        <h2>More delivery chances, last 30 days</h2>
        <div className="pair"><span>Buyers who were offered {PLAN.total} a month for {naira(PLAN.price)}</span><b>{plans.offered}</b></div>
        <div className="pair"><span>Said yes</span><b>{plans.yes}</b></div>
        <div className="pair"><span>Paid</span><b>{plans.paid}</b></div>
        <div className="pair"><span>Did not pay, but still bought</span><b>{plans.stayed}</b></div>
        <div className="pair"><span>Did not pay, and bought nothing for a week</span><b>{plans.gone}</b></div>
      </section>
      <section className="card"><h2>Busiest shops this week</h2>{shops.slice(0, 5).map((s) => <ShopLine key={s.id} shop={s} />)}{!shops.length && <Empty>No shop has opened yet.</Empty>}</section>
    </>
  );
}
