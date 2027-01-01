import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppIcon, Icon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { orderTotal, sizeText, StatusTag, Steps, Thumb } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { naira } from '@/lib/money';
import { paidBy } from '@/lib/pay-text';
import { myShop } from '@/lib/my-shop';
import type { OrderStatus } from '@/lib/orders';
import { messagesOf, ordersOf } from '@/lib/shop-data';
import { readyText } from '@/lib/ready';
import { advance, askAgain, askRefund, refused } from '../../actions';

const PATH: [OrderStatus, string, string][] = [['paid', 'Pack it', 'Paid'], ['packed', 'Call the rider', 'Packed'], ['on_the_way', 'On its way', 'Sent out'], ['delivered', 'Delivered', 'Delivered']];
const BUTTON: Partial<Record<OrderStatus, [OrderStatus, string]>> = { paid: ['packed', 'I have packed it'], packed: ['on_the_way', 'The rider has it'], on_the_way: ['delivered', 'It has been delivered'] };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const shop = await myShop();
  const { id } = await params;
  const [order] = /^[0-9a-f-]{36}$/.test(id) ? await ordersOf(shop.id, id) : [];
  if (!order) notFound();
  const talk = order.chat_id ? (await messagesOf(shop.id, order.chat_id)).slice(-6) : [];
  const at = PATH.findIndex(([s]) => s === order.status);
  const next = BUTTON[order.status];

  const how = paidBy(order.method);
  const ready = readyText(order);

  return (
    <DashPage title={`${order.buyer.split(' ')[0]}’s order`} sub={`Order ${order.number}, ${order.area === '' ? 'not paid yet' : order.area === 'Pickup' ? 'to pick up' : `going to ${order.area}`}.`}>
      <div className="cols">
        <div className="c7 stack">
          {at >= 0 && <Steps steps={PATH.map(([, now, done], i) => ({ big: i < at ? 'Done' : i === at ? 'Now' : i === at + 1 ? 'Next' : 'Later', small: i < at ? done : now, tone: i < at ? 'k' : i === at ? 'y' : undefined }))} />}
          <section className="card">
            <h2>What to pack</h2>
            {order.lines.map((l) => (
              <div className="row" key={l.item_id + l.size}><Thumb src={l.photo} size={84} /><span className="grow"><b>{l.name}{sizeText(l.size)}</b><span className="muted">{l.quantity} at {naira(l.price)}</span></span></div>
            ))}
            {order.gift && <p className="pair"><span>It is a gift</span><b>Leave the price off</b></p>}
            {order.note && <p className="pair"><span>{order.note}</span></p>}
            {ready && <p className="row"><Icon name="bike" /><b className="grow">{ready}</b></p>}
            {next && (
              <Form action={advance}>
                <input type="hidden" name="id" value={order.id} /><input type="hidden" name="to" value={next[0]} />
                <button className="btn">{ready && !order.ready_at ? 'Send it anyway' : next[1]} <Icon name="tick" /></button>
              </Form>
            )}
            {ready && !order.ready_at && <Form action={askAgain}><input type="hidden" name="id" value={order.id} /><button className="btn soft">Ask them again</button></Form>}
          </section>
          {talk.length > 0 && (
            <section className="card">
              <div className="between"><h2>The chat that sold it</h2><Link className="btn small soft" href={`/dashboard/chats?id=${order.chat_id}`}>Open</Link></div>
              <div className="talk">{talk.map((m) => <div key={m.id} className={`bubble ${m.who}`}>{m.body}</div>)}</div>
            </section>
          )}
        </div>
        <div className="c5 stack">
          <section className="card">
            <div className="between"><h2>Payment</h2><StatusTag status={order.status} /></div>
            <div className="sum">{naira(orderTotal(order))}</div>
            <p className="row"><Icon name="shield" /><b>{order.status === 'waiting' ? 'Not paid yet. We keep the goods aside for 30 minutes' : order.by_bachs ? `Confirmed by Bachs${how ? `, ${how}` : ''}` : 'Paid'}</b></p>
            {order.twice && <p className="card deep"><b>Paid twice.</b> Bachs cannot send the second {naira(order.twice_paid ?? orderTotal(order))} back by itself. Please return it to {order.buyer}.</p>}
            <div className="pair"><span>Goods</span><span>{naira(order.goods_total)}</span></div>
            <div className="pair"><span>Delivery{order.chance ? `, lowest price (normally ${naira(order.delivery_full)})` : ''}</span><span>{naira(order.delivery)}</span></div>
          </section>
          <section className="card">
            <h2>Buyer</h2>
            <div className="row"><span className="face-tile">{order.buyer.slice(0, 2).toUpperCase()}</span><span className="grow"><b>{order.buyer}</b><span className="muted">{[order.address || order.area, order.phone].filter(Boolean).join(', ')}</span></span>{order.app && <AppIcon app={order.app} />}</div>
            {order.courier && <div className="row"><Icon name="bike" /><span className="grow"><b>{order.courier}</b><span className="muted">{order.rider_go_at ? 'Told to go. ' : order.rider_told_at ? 'Told to wait for the buyer. ' : ''}{shop.ahia_pays_courier ? 'Ahia pays them from this order' : 'You pay them yourself'}</span></span><b>{naira(order.delivery)}</b></div>}
          </section>
          {order.status === 'on_the_way' && order.area !== 'Pickup' && (
            <section className="card">
              <h2>It came back?</h2>
              <Form action={refused}>
                <input type="hidden" name="id" value={order.id} />
                <div className="pick tall">
                  <label><input type="radio" name="whose" value="buyer" /><span><b>The buyer did not want it</b><em>{naira(order.goods_total)} can go back. The rider keeps {naira(order.delivery)}.</em></span></label>
                  <label><input type="radio" name="whose" value="shop" /><span><b>We sent the wrong thing</b><em>{naira(order.goods_total + order.delivery)} goes back. You pay the rider.</em></span></label>
                </div>
                <label className="acts"><input type="checkbox" name="back" defaultChecked style={{ width: 24, height: 24 }} /> Put it back in stock</label>
                <button className="btn soft">Save</button>
              </Form>
            </section>
          )}
          {['paid', 'packed', 'on_the_way', 'delivered'].includes(order.status) && (
            <section className="card">
              <h2>Something wrong?</h2>
              <Form action={askRefund}>
                <input type="hidden" name="id" value={order.id} />
                <label className="field">What happened?<input name="reason" maxLength={300} placeholder="Wrong size came" /></label>
                <button className="btn soft">Start a refund</button>
              </Form>
            </section>
          )}
        </div>
      </div>
    </DashPage>
  );
}
