import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon, Mark } from '@/components/icons';
import './open.css';

export const metadata: Metadata = { title: 'Open your shop' };

/** Holds the place of shop setup until accounts and the database are in. */
export default function OpenPage() {
  return (
    <main className="opening-soon">
      <Link className="logo" href="/"><Mark />Ahia</Link>
      <div>
        <h1>The doors open soon</h1>
        <p className="lead">We are still building this part. Until then, walk into the demo shop and see how yours will look.</p>
        <Link className="btn" href="/shop/ziva-wears">Try the demo shop <Icon name="arrow" /></Link>
      </div>
    </main>
  );
}
