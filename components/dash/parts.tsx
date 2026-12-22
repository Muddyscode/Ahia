import Link from 'next/link';
import { Icon } from '@/components/icons';
import { naira } from '@/lib/money';
import { STATUS_NAMES, type OrderStatus } from '@/lib/orders';
import type { OrderRow } from '@/lib/shop-data';

const TONE: Partial<Record<OrderStatus, string>> = { paid: 'y', refund_asked: 'r', delivered: 'k' };
export const StatusTag = ({ status }: { status: OrderStatus }) => <span className={`tag ${TONE[status] ?? ''}`}>{STATUS_NAMES[status]}</span>;

export function Thumb({ src, size = 56 }: { src: string | null; size?: number }) {
  const style = { width: size, height: size };
  return src ? <img className="thumb" src={src} alt="" style={style} /> : <span className="thumb" style={style}><Icon name="box" /></span>;
}
export const sizeText = (size: string) => (size === 'one' ? '' : `, ${size}`);
export const orderTotal = (o: OrderRow) => o.goods_total + o.delivery;

export function OrderLine({ order: o }: { order: OrderRow }) {
  return (
    <Link className="row link" href={`/dashboard/orders/${o.id}`}>
      <Thumb src={o.lines[0]?.photo ?? null} />
      <span className="grow"><b>{o.buyer}</b><span className="muted">{o.lines.map((l) => l.name + sizeText(l.size)).join(' and ')}</span></span>
      <b className="wide-only">{naira(orderTotal(o))}</b>
      <StatusTag status={o.status} />
    </Link>
  );
}

/** Steps that climb. Each block is a real part of the picture, tallest last. */
export function Steps({ steps }: { steps: { big: string; small: string; tone?: string }[] }) {
  return (
    <div className="steps">
      {steps.map((s, i) => (
        <div key={s.small} className={s.tone} style={{ '--n': i, '--of': steps.length - 1 } as React.CSSProperties}><strong>{s.big}</strong><span>{s.small}</span></div>
      ))}
    </div>
  );
}

export function Bars({ values, from, to, label }: { values: { name: string; value: number }[]; from: string; to: string; label: string }) {
  const most = Math.max(1, ...values.map((v) => v.value));
  return (
    <figure aria-label={label}>
      <div className="bars">
        {values.map((v, i) => (
          <i key={i} title={`${v.name}: ${naira(v.value)}`} className={i === values.length - 1 ? 'now' : ''} style={{ height: `${Math.max(3, (v.value / most) * 100)}%`, animationDelay: `${i * 45}ms` }} />
        ))}
      </div>
      <figcaption className="muted between"><span>{from}</span><span>{to}</span></figcaption>
    </figure>
  );
}

export function Switch({ on, which, label, action }: { on: boolean; which: string; label: string; action: (d: FormData) => Promise<void> }) {
  return (
    <form action={action} style={{ display: 'flex' }}>
      <input type="hidden" name="which" value={which} />
      <button className="switch" role="switch" aria-checked={on} aria-label={label} />
    </form>
  );
}
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="muted empty">{children}</p>;
