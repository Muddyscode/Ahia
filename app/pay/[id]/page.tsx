import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/icons';
import { Form } from '@/components/ui/form';
import '@/components/ui/ui.css';
import { KeepFresh } from '@/components/ui/fresh';
import { BACHS_ON, bachsTakes } from '@/lib/bachs';
import { run } from '@/lib/db';
import { SHOPS_OPEN, TEST_MODE } from '@/lib/env';
import { lookAtPayment } from '@/lib/find-payments';
import { naira } from '@/lib/money';
import type { OrderStatus } from '@/lib/orders';
import { COLOURS, type Colour } from '@/lib/shops';
import { pay, pretendToPay } from './actions';
import './pay.css';

export const metadata: Metadata = { title: 'Pay', robots: { index: false } };

type Bill = { status: OrderStatus; open: boolean; total: number; area: string; test: boolean; practice: boolean; shop: string; colour: Colour; lines: { name: string; size: string; quantity: number }[] };

/** One price, delivery included. The address is not shown, because links get passed around. */
export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const real = SHOPS_OPEN && /^[0-9a-f-]{36}$/.test(id);
  // They may have just come back from paying.
  if (real) await lookAtPayment(id);
  const [bill] = real ? await run<Bill>(
    `select o.status, coalesce(o.status = 'waiting' and o.hold_until > now(), false) as open, o.goods_total + o.delivery as total, o.area, o.test, coalesce(c.app = 'try', false) as practice, s.name as shop, s.colour,
       (select json_agg(json_build_object('name', l.name, 'size', l.size, 'quantity', l.quantity)) from order_lines l where l.order_id = o.id) as lines
     from orders o join shops s on s.id = o.shop_id left join chats c on c.id = o.chat_id where o.id = $1`, [id]) : [];
  if (!bill) notFound();
  const paid = !['waiting', 'cancelled'].includes(bill.status);
  const c = COLOURS[bill.colour];
  return (
    <main className="ui pay" style={{ '--sc': c.main, '--sd': c.deep } as React.CSSProperties}>
      <section className="bill" key={bill.status}>
        <p className="who">{bill.shop}</p>
        <h1>{paid ? 'Paid' : naira(bill.total)}</h1>
        <p>{paid ? `${naira(bill.total)} came in. Go back to your chat, the shop will write to you there.` : bill.area === 'Pickup' ? 'To pick up. Nothing more to pay.' : `Delivered to ${bill.area}. Nothing more to pay.`}</p>
        <div className="stairs" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ '--n': i } as React.CSSProperties} />)}</div>
      </section>
      <section className="what">
        {bill.lines.map((l) => <p className="pair" key={l.name + l.size}><b>{l.name}{l.size === 'one' ? '' : `, ${l.size}`}</b><span>{l.quantity}</span></p>)}
        {bill.open && <KeepFresh />}
        {bill.open && (bachsTakes(bill)
          ? <Form action={pay}><input type="hidden" name="id" value={id} /><button className="btn full">Pay {naira(bill.total)}</button><p className="muted">{bill.test ? 'This is a test, so no money moves. Do not type a real card.' : 'You pay on the secure page of Bachs. This page tells you when your money is in.'}</p></Form>
          : TEST_MODE && bill.test && !BACHS_ON
          ? <Form action={pretendToPay}><input type="hidden" name="id" value={id} /><button className="btn full">Pretend to pay {naira(bill.total)}</button><p className="muted">This is a test. No money moves.</p></Form>
          : <p className="card"><b>Payments are not switched on yet.</b> Please do not send money anywhere else for this order.</p>)}
        {!bill.open && !paid && <p className="card"><b>This payment has closed.</b> Ask the shop in your chat and it will open a new one.</p>}
        {paid && <p className="row"><Icon name="shield" /><b>Confirmed{bill.test ? ' (test payment)' : ' by Bachs'}</b></p>}
        {bill.practice && !bill.open && <Link className="btn soft" href="/dashboard/try">Back to your practice chat</Link>}
      </section>
    </main>
  );
}
