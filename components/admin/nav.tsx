'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/icons';

const PLACES: [string, IconName, string][] = [['/admin', 'home', 'Overview'], ['/admin/shops', 'shop', 'Shops'], ['/admin/checks', 'shield', 'Checks'], ['/dashboard', 'back', 'My shop']];
export function AdminNav() {
  const at = usePathname();
  return (
    <nav className="admin-nav" aria-label="Admin">
      {PLACES.map(([href, icon, name]) => {
        const on = href === '/admin' ? at === href : at.startsWith(href);
        return <Link key={href} href={href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><Icon name={icon} size={21} /><span>{name}</span></Link>;
      })}
    </nav>
  );
}
