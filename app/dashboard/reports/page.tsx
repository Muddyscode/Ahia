import { DashPage } from '@/components/dash/page';
import { Bars, Empty } from '@/components/dash/parts';
import { naira } from '@/lib/money';
import { myShop } from '@/lib/my-shop';
import { savedOf, stopsOf, WHY_NAMES } from '@/lib/saved';
import { lastWeek, missedOf } from '@/lib/shop-data';

export default async function ReportsPage() {
  const shop = await myShop();
  const [{ days, best }, missed, saved, stops] = await Promise.all([lastWeek(shop.id), missedOf(shop.id), savedOf(shop.id, 6), stopsOf(shop.id)]);
  return (
    <DashPage title="The week, told" sub="What sold, and how much.">
      <div className="cols">
        <section className="card c7"><h2>Last 7 days</h2><div className="sum">{naira(days.reduce((t, d) => t + d.sold, 0))}</div><Bars values={days.map((d) => ({ name: d.day, value: d.sold }))} from={days[0].day} to="Today" label="Sales for each of the last 7 days" /></section>
        <section className="card c5"><h2>What sold best</h2>{best.map((b) => <div className="row" key={b.name}><span className="grow"><b>{b.name}</b><span className="muted">{b.sold} sold</span></span><b>{naira(b.money)}</b></div>)}{!best.length && <Empty>Nothing sold in these 7 days.</Empty>}</section>
        <section className="card c7">
          <h2>What Ahia saved you in 7 days</h2>
          <div className="pair"><span>Rider trips not wasted, {saved.trips.n}</span><b>{naira(saved.trips.money)}</b></div>
          <div className="pair"><span>Goods kept when no payment came, {saved.fakes.n}</span><b>{naira(saved.fakes.money)}</b></div>
          <div className="pair"><span>Sales that came back, {saved.back.n}</span><b>{naira(saved.back.money)}</b></div>
          <p className="muted">A trip counts when the buyer was not ready and the order stayed with you. Goods count when a buyer said they had paid, and nothing came. Sales that came back were paid within 7 days of Ahia asking why the buyer left.</p>
        </section>
        <section className="card c5">
          <h2>Where buyers stop</h2>
          <div className="pair"><span>Wrote to you</span><b>{stops.wrote}</b></div>
          <div className="pair"><span>Chose something</span><b>{stops.chose}</b></div>
          <div className="pair"><span>Got a payment</span><b>{stops.sent}</b></div>
          <div className="pair"><span>Paid</span><b>{stops.paid}</b></div>
          {stops.why.map((w) => <div className="pair" key={w.reason ?? 'none'}><span>{WHY_NAMES[w.reason ?? 'none']}</span><span>{w.n}</span></div>)}
          <p className="muted">The last 30 days.</p>
        </section>
        <section className="card"><h2>They asked, and you do not have it</h2>{missed.map((m) => <div className="row" key={m.what}><b className="grow">{m.what[0].toUpperCase() + m.what.slice(1)}</b><span className="tag">{m.times === 1 ? 'Once' : `${m.times} times`}</span></div>)}{!missed.length && <Empty>Nothing so far. This is where money you are missing shows up.</Empty>}</section>
      </div>
    </DashPage>
  );
}
