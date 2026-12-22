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

type Props = { night: boolean; title: string; sub: string; nightTitle?: string; nightSub?: string; tall?: boolean; children: React.ReactNode };

/** The sky follows the time in Lagos. The sun and moon button overrules it. */
export function Shell({ night: start, title, sub, nightTitle, nightSub, tall, children }: Props) {
  const [night, setNight] = useState(start);
  const at = usePathname();
  const tab = TABS.findLast(([href]) => (href === '/dashboard' ? at === href : at.startsWith(href)))?.[0] ?? '/dashboard/more';
  const choose = (n: boolean) => {
    setNight(n);
    document.cookie = `ahia_sky=${n ? 'night' : 'day'}; path=/; max-age=43200; samesite=lax`;
  };
  const nav = (where: string) => (
    <nav className={`glass-bar ${where}`} aria-label="Dashboard">
      {TABS.map(([href, icon, name]) => (
        <Link key={href} href={href} className={href === tab ? 'on' : ''} aria-current={href === tab ? 'page' : undefined}><Icon name={icon} size={20} /><span>{name}</span></Link>
      ))}
    </nav>
  );

  return (
    <div className={`ui dash ${night ? 'night' : ''}`}>
      <header className={`sky ${tall ? 'tall' : ''}`}>
        <div className="day-sky" /><div className="night-sky" />
        <img className="cloud one" src="/img/cloud.webp" alt="" /><img className="cloud two" src="/img/cloud.webp" alt="" />
        <div className="orb sun" /><div className="orb moon" />
        <div className="dash-top">
          <Link className="logo" href="/dashboard"><Mark />Ahia</Link>
          {nav('top')}
          <div className="day-night" role="group" aria-label="Sky">
            <button aria-label="Day" aria-pressed={!night} onClick={() => choose(false)}><Icon name="sun" size={20} /></button>
            <button aria-label="Night" aria-pressed={night} onClick={() => choose(true)}><Icon name="moon" size={20} /></button>
          </div>
        </div>
        <div className="sky-title" key={night && nightTitle ? 'n' : 'd'}>
          <h1>{(night && nightTitle) || title}</h1>
          <p>{(night && nightSub) || sub}</p>
        </div>
        <div className="sky-steps" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--n': i } as React.CSSProperties} />)}</div>
      </header>
      <main className="dash-main">{children}</main>
      {nav('dock')}
    </div>
  );
}
