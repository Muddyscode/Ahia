import Link from 'next/link';
import { AppIcon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Empty } from '@/components/dash/parts';
import { APP_NAMES } from '@/lib/chats';
import { myShop } from '@/lib/my-shop';
import { chatsOf, messagesOf } from '@/lib/shop-data';

export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const shop = await myShop();
  const chats = await chatsOf(shop.id);
  const { id } = await searchParams;
  const open = chats.find((c) => c.id === id) ?? chats[0];
  const messages = open ? await messagesOf(shop.id, open.id) : [];
  return (
    <DashPage title="Chats" sub="Read along while Ahia sells.">
      <div className="cols">
        <section className="card c5">
          <h2>Buyers</h2>
          {chats.map((c) => (
            <Link className="row link" key={c.id} href={`/dashboard/chats?id=${c.id}#talk`} aria-current={c.id === open.id ? 'true' : undefined}>
              <span className="face-tile">{(c.buyer || '?').slice(0, 2).toUpperCase()}</span>
              <span className="grow"><b>{c.buyer || 'New buyer'}</b><span className="muted">{c.last.slice(0, 60)}</span></span><AppIcon app={c.app} />
            </Link>
          ))}
          {!chats.length && <Empty>No chats yet. They appear here as soon as a buyer writes.</Empty>}
        </section>
        {open && (
          <section className="card c7" id="talk">
            <h2>{open.buyer || 'New buyer'}, on {APP_NAMES[open.app]}</h2>
            <div className="talk">{messages.map((m) => <div key={m.id} className={`bubble ${m.who}`}>{m.body}{m.who !== 'event' && <small>{m.time}</small>}</div>)}</div>
            <p className="muted" style={{ marginTop: 18 }}>You will be able to step in from here once your chat app is connected.</p>
          </section>
        )}
      </div>
    </DashPage>
  );
}
