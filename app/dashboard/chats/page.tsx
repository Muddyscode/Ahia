import Link from 'next/link';
import { AppIcon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Empty } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { KeepFresh } from '@/components/ui/fresh';
import { APP_NAMES } from '@/lib/chats';
import { myShop } from '@/lib/my-shop';
import { CAN_SEND } from '@/lib/send';
import { chatsOf, messagesOf } from '@/lib/shop-data';
import { sendAgain, takeOver, tryAnswering, writeToBuyer } from '../actions';

function Bubble({ m }: { m: Awaited<ReturnType<typeof messagesOf>>[number] }) {
  return (
    <div className={`bubble ${m.who}`}>
      {m.photos.map((p) => <img key={p} src={p} alt="" />)}{m.body}
      {m.who !== 'event' && <small>{m.who === 'owner' ? `You, ${m.time}` : m.time}</small>}
      {m.failed && <form action={sendAgain}><input type="hidden" name="message" value={m.id} /><button className="btn small strong">Did not send. Try again</button></form>}
    </div>
  );
}

export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const shop = await myShop();
  const chats = await chatsOf(shop.id);
  const { id } = await searchParams;
  const open = chats.find((c) => c.id === id) ?? chats[0];
  const messages = open ? await messagesOf(shop.id, open.id) : [];
  return (
    <DashPage title="Chats" sub="Read along while Ahia sells.">
      <KeepFresh />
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
            <div className="between">
              <h2>{open.buyer || 'New buyer'}, on {APP_NAMES[open.app]}</h2>
              {CAN_SEND(open.app) && <form action={takeOver}><input type="hidden" name="id" value={open.id} /><button className="btn small soft">{open.taken_over ? 'Let Ahia answer' : 'I will answer'}</button></form>}
            </div>
            <div className="talk">{messages.map((m) => <Bubble key={m.id} m={m} />)}</div>
            {open.stuck && <form action={tryAnswering} className="row"><input type="hidden" name="id" value={open.id} /><span className="grow"><b>Ahia could not answer this one</b><span className="muted">Reply yourself, or let it try again.</span></span><button className="btn small soft">Try again</button></form>}
            {CAN_SEND(open.app) ? (
              <Form action={writeToBuyer} className="write" key={messages.filter((m) => m.who === 'owner').length}>
                <input type="hidden" name="id" value={open.id} />
                <input className="box" name="body" maxLength={1500} aria-label="Your message" placeholder={open.taken_over ? 'Write to the buyer' : 'Step in and write'} autoComplete="off" />
                <button className="btn">Send</button>
              </Form>
            ) : <p className="muted" style={{ marginTop: 18 }}>{APP_NAMES[open.app]} is not connected yet, so you can only read here.</p>}
          </section>
        )}
      </div>
    </DashPage>
  );
}
