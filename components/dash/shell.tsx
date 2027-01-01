'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Icon, Mark, type IconName } from '@/components/icons';

const TABS: [string, IconName, string][] = [
  ['/dashboard', 'home', 'Today'],
  ['/dashboard/orders', 'box', 'Orders'],
  ['/dashboard/stock', 'shop', 'Stock'],
  ['/dashboard/chats', 'chat', 'Chats'],
  ['/dashboard/money', 'money', 'Money'],
  ['/dashboard/more', 'more', 'More'],
];

/** The one figure the day is about. It takes the big place in the sky. */
export type Figure = { sum: string; line: string };
type Props = { night: boolean; title: string; sub: string; figure?: Figure; children: React.ReactNode };

/** The sky follows the time in Lagos. The sun and moon button overrules it. */
export function Shell({ night: start, title, sub, figure, children }: Props) {
  const [night, setNight] = useState(start);
  const at = usePathname();
  const tab = TABS.findLast(([href]) => (href === '/dashboard' ? at === href : at.startsWith(href)))?.[0] ?? '/dashboard/more';
  const choose = (n: boolean) => {
    setNight(n);
    document.cookie = `ahia_sky=${n ? 'night' : 'day'}; path=/; max-age=43200; samesite=lax`;
  };
  return (
    <div className={`ui dash ${night ? 'night' : ''}`}>
      <nav className="rail" aria-label="Dashboard">
        <Link className="logo" href="/dashboard"><Mark />Ahia</Link>
        {TABS.map(([href, icon, name]) => (
          <Link key={href} href={href} className={href === tab ? 'on' : ''} aria-current={href === tab ? 'page' : undefined}><Icon name={icon} size={24} /><span>{name}</span></Link>
        ))}
      </nav>
      <div className="desk">
        <header className={`sky ${figure ? 'tall' : ''}`}>
          <div className="day-sky" /><div className="night-sky" />
          <img className="cloud one" src="/img/cloud.webp" alt="" /><img className="cloud two" src="/img/cloud.webp" alt="" />
          <div className="day-night" role="group" aria-label="Sky">
            <button aria-label="Day" aria-pressed={!night} onClick={() => choose(false)}><Icon name="sun" size={20} /></button>
            <button aria-label="Night" aria-pressed={night} onClick={() => choose(true)}><Icon name="moon" size={20} /></button>
          </div>
          <div className="sky-title">
            <h1>{title}</h1>
            <p>{sub}</p>
          </div>
          {figure && <p className="figure"><strong>{figure.sum}</strong>{figure.line}</p>}
        </header>
        <main className="dash-main">{children}</main>
      </div>
    </div>
  );
}
