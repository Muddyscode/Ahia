import Link from 'next/link';
import type { AdminShop } from '@/lib/admin';
import { naira } from '@/lib/money';
import { COLOURS } from '@/lib/shops';

export const Title = ({ children, sub }: { children: React.ReactNode; sub: string }) => <header><h1>{children}</h1><p className="muted">{sub}</p></header>;

export function Facts({ facts }: { facts: [string, string, string][] }) {
  return <div className="facts">{facts.map(([name, value, note]) => <div className="card" key={name}><span className="muted">{name}</span><strong>{value}</strong><span className="muted">{note}</span></div>)}</div>;
}

export function ShopLine({ shop: s }: { shop: AdminShop }) {
  const [tag, tone] = s.stopped_at ? ['Stopped', 'r'] : s.paused_at ? ['Closed by owner', ''] : s.week_orders ? ['Selling', 'k'] : ['Open', ''];
  return (
    <Link className="row link" href={`/admin/shops/${s.id}`}>
      <span className="face-tile" style={{ background: COLOURS[s.colour].main }}>{s.name.slice(0, 2).toUpperCase()}</span>
      <span className="grow"><b>{s.name}</b><span className="muted">{[s.sells.join(', '), s.place].filter(Boolean).join('. ')}</span></span>
      <b className="wide-only">{naira(s.week)}</b><span className={`tag ${tone}`}>{tag}</span>
    </Link>
  );
}
