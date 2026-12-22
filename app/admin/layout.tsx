import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminNav } from '@/components/admin/nav';
import { Mark } from '@/components/icons';
import { requireAdmin } from '@/lib/admin';
import '@/components/ui/ui.css';
import '@/components/dash/dash.css';
import '@/components/admin/admin.css';

export const metadata: Metadata = { title: 'Ahia admin', robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="ui night admin">
      <aside className="admin-side"><Link className="logo" href="/admin"><Mark />Ahia</Link><AdminNav /></aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
