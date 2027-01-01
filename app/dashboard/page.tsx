import Link from 'next/link';
import { Icon, type IconName } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Bars, Empty, OrderLine, Thumb } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { TEST_MODE } from '@/lib/env';
import { naira } from '@/lib/money';
import { refundOf } from '@/lib/orders';
import { myShop } from '@/lib/my-shop';
import { areasOf, chatsOf, itemsOf, leftOf, lessonsOf, ordersOf, today } from '@/lib/shop-data';
import { pretendSale } from './actions';

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const shop = await myShop();
  const [sums, chats, orders, items, areas, lessons, { new: justOpened }] = await Promise.all([
    today(shop.id), chatsOf(shop.id), ordersOf(shop.id), itemsOf(shop.id), areasOf(shop.id), lessonsOf(shop.id), searchParams]);

  const refunds = orders.filter((o) => o.status === 'refund_asked');
  const pack = orders.filter((o) => o.status === 'paid').length;
  const unknown = lessons.filter((l) => !l.answer).length;
  const low = items.filter((i) => leftOf(i) <= 2);
  const needs: [IconName, string, string, string][] = [
    ...refunds.map((o): [IconName, string, string, string] => ['back', `Refund ${naira(refundOf(o))} to ${o.buyer}?`, o.refund_reason || 'They asked for their money back.', '/dashboard/refunds']),
    ...chats.filter((c) => c.stuck).slice(0, 3).map((c): [IconName, string, string, string] => ['chat', `${c.buyer || 'A buyer'} is waiting for a reply`, 'Ahia could not answer this one.', `/dashboard/chats?id=${c.id}`]),
    ...(pack ? [['box', `${pack} ${pack === 1 ? 'order' : 'orders'} to pack`, 'Paid and confirmed.', '/dashboard/orders'] as [IconName, string, string, string]] : []),
    ...(unknown ? [['chat', `${unknown} ${unknown === 1 ? 'question' : 'questions'} it could not answer`, 'Answer once and it remembers.', '/dashboard/teach'] as [IconName, string, string, string]] : []),
    ...(areas.length ? [] : [['bike', 'Where do you deliver?', 'Ahia needs your areas and charges.', '/dashboard/delivery'] as [IconName, string, string, string]]),
  ];
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Lagos' }).format(new Date()));
  const first = Math.min(8, hour, ...sums.hours.map((h) => h.hour));
  const hours = Array.from({ length: hour - first + 1 }, (_, i) => ({ name: `${first + i}:00`, value: sums.hours.find((h) => h.hour === first + i)?.sold ?? 0 }));

  return (
    <DashPage tall title={justOpened ? 'You are open' : `Hello, ${shop.name}`} sub={justOpened ? 'Your shop link is live. Share it anywhere.' : sums.orders ? `${sums.orders} sold today.` : 'Quiet so far today.'}
      nightTitle={justOpened ? undefined : `Rest, ${shop.name}`} nightSub={justOpened ? undefined : sums.orders ? `${sums.orders} sold today. We will call you if you are needed.` : 'We will call you if you are needed.'}>
      {shop.stopped_at && <section className="card deep"><b>Ahia has stopped new orders in your shop.</b> We are checking something, and we will write to you.</section>}
      {!shop.stopped_at && shop.paused_at && <section className="card deep"><b>Your shop is closed.</b> Nobody can buy until you <Link href="/dashboard/settings"><b>open it again</b></Link>.</section>}
      {TEST_MODE && (
        <section className="card test-note">
          <div className="grow"><b>See Ahia make a sale.</b> We send a buyer to your shop, and you watch the order come in.</div>
          <Form action={pretendSale}><button className="btn">Send me a buyer</button></Form>
        </section>
      )}
      <div className="cols even">
        <section className="card c5">
          <h2>Sold today</h2>
          <div className="sum">{naira(sums.sold)}</div>
          <p className="muted">{!sums.orders ? 'No orders yet.' : sums.orders === 1 ? '1 order, confirmed paid.' : `${sums.orders} orders, every one confirmed paid.`}</p>
          <Bars values={hours} from={`${first}:00`} to="Now" label="Sales by the hour" />
        </section>
        <section className="card c7">
          <h2>Needs you</h2>
          {needs.map(([icon, title, sub, href]) => (
            <Link className="row link" key={title} href={href}><Icon name={icon} /><span className="grow"><b>{title}</b><span className="muted">{sub}</span></span><Icon name="arrow" /></Link>
          ))}
          {!needs.length && <Empty>Nothing right now.</Empty>}
        </section>
        <section className="card c7">
          <h2>Latest orders</h2>
          {orders.slice(0, 4).map((o) => <OrderLine key={o.id} order={o} />)}
          {!orders.length && <Empty>Share your shop link and the first one will land here: <Link href={`/shop/${shop.slug}`}><b>see your shop</b></Link>.</Empty>}
        </section>
        <section className="card c5">
          <h2>About to finish</h2>
          {low.slice(0, 5).map((i) => (
            <Link className="row link" key={i.id} href={`/dashboard/stock/${i.id}`}><Thumb src={i.photo} /><b className="grow">{i.name}</b><span className={`tag ${leftOf(i) ? 'y' : 'r'}`}>{leftOf(i) ? `${leftOf(i)} left` : 'Finished'}</span></Link>
          ))}
          {!low.length && <Empty>Your shelf is full.</Empty>}
        </section>
      </div>
    </DashPage>
  );
}
