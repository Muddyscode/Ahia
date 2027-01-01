import Link from 'next/link';
import { DashPage } from '@/components/dash/page';
import { Empty, OrderLine } from '@/components/dash/parts';
import { Form, Sure } from '@/components/ui/form';
import { naira } from '@/lib/money';
import { refundOf } from '@/lib/orders';
import { myShop } from '@/lib/my-shop';
import { ordersOf } from '@/lib/shop-data';
import { decideRefund } from '../actions';

export default async function RefundsPage() {
  const shop = await myShop();
  const orders = await ordersOf(shop.id);
  const waiting = orders.filter((o) => o.status === 'refund_asked');
  const done = orders.filter((o) => o.status === 'refunded');
  return (
    <DashPage title="Refunds" sub={waiting.length ? `${waiting.length} waiting for your answer.` : 'Nobody is waiting.'}>
      {waiting.map((o) => (
        <section className="card" key={o.id} style={{ background: 'var(--red)', color: '#fff' }}>
          <p className="card-title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>{naira(refundOf(o))} back to {o.buyer.split(' ')[0]}?</p>
          <p style={{ margin: '12px 0 20px' }}>{o.refund_reason ? `“${o.refund_reason}”` : 'No reason was given.'} <Link href={`/dashboard/orders/${o.id}`}><b>See the order</b></Link></p>
          <div className="acts">
            <Form action={decideRefund}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="decision" value="refund" /><Sure className="btn" ask={`Yes, send ${naira(refundOf(o))} back`}>Refund</Sure></Form>
            <Form action={decideRefund}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="decision" value="keep" /><Sure className="btn glass" ask="Yes, close it without a refund">Do not refund</Sure></Form>
          </div>
        </section>
      ))}
      <section className="card"><h2>Finished</h2>{done.map((o) => <OrderLine key={o.id} order={o} />)}{!done.length && <Empty>No refunds so far.</Empty>}</section>
    </DashPage>
  );
}
