import { DashPage } from '@/components/dash/page';
import { Bars, Empty } from '@/components/dash/parts';
import { naira } from '@/lib/money';
import { myShop } from '@/lib/my-shop';
import { lastWeek, missedOf } from '@/lib/shop-data';

export default async function ReportsPage() {
  const shop = await myShop();
  const [{ days, best }, missed] = await Promise.all([lastWeek(shop.id), missedOf(shop.id)]);
  return (
    <DashPage title="The week, told" sub="What sold, and how much.">
      <div className="cols">
        <section className="card c7"><h2>Last 7 days</h2><div className="sum">{naira(days.reduce((t, d) => t + d.sold, 0))}</div><Bars values={days.map((d) => ({ name: d.day, value: d.sold }))} from={days[0].day} to="Today" label="Sales for each of the last 7 days" /></section>
        <section className="card c5"><h2>What sold best</h2>{best.map((b) => <div className="row" key={b.name}><span className="grow"><b>{b.name}</b><span className="muted">{b.sold} sold</span></span><b>{naira(b.money)}</b></div>)}{!best.length && <Empty>Nothing sold in these 7 days.</Empty>}</section>
        <section className="card"><h2>They asked, and you do not have it</h2>{missed.map((m) => <div className="row" key={m.what}><b className="grow">{m.what[0].toUpperCase() + m.what.slice(1)}</b><span className="tag">{m.times === 1 ? 'Once' : `${m.times} times`}</span></div>)}{!missed.length && <Empty>Nothing so far. This is where money you are missing shows up.</Empty>}</section>
      </div>
    </DashPage>
  );
}
