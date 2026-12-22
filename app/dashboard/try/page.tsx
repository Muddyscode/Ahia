import Link from 'next/link';
import { DashPage } from '@/components/dash/page';
import { Empty } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { KeepFresh } from '@/components/ui/fresh';
import { AGENT_ON } from '@/lib/agent/gemini';
import { run } from '@/lib/db';
import { myShop } from '@/lib/my-shop';
import { messagesOf } from '@/lib/shop-data';
import { practise, practiseAgain } from '../actions';

export default async function TryPage() {
  const shop = await myShop();
  const [chat] = await run<{ id: string }>(`select id from chats where shop_id = $1 and app = 'try'`, [shop.id]);
  const messages = chat ? await messagesOf(shop.id, chat.id) : [];
  const orders = chat ? await run<{ id: string }>(`select id from orders where chat_id = $1 and status = 'waiting'`, [chat.id]) : [];
  return (
    <DashPage title="Play the buyer" sub="Only you see this chat.">
      <KeepFresh />
      <section className="card practice">
        {messages.length > 0 && <form action={practiseAgain} style={{ textAlign: 'right' }}><button className="btn small soft">Start again</button></form>}
        <div className="talk">
          {messages.map((m) => (
            <div key={m.id} className={`bubble ${m.who === 'buyer' ? 'agent' : m.who === 'agent' ? 'buyer' : 'event'}`}>
              {m.photos.map((p) => <img key={p} src={p} alt="" />)}{m.body}
              {orders.some((o) => o.id === m.order_id) && <div><Link className="btn small" href={`/pay/${m.order_id}`}>Pay</Link></div>}
            </div>
          ))}
          {!messages.length && <Empty>{AGENT_ON ? 'Ask for something. Bargain. Send one word. See if it keeps up.' : 'Ahia needs its Google key before it can talk. Everything else is ready.'}</Empty>}
        </div>
        <Form action={practise} className="write" key={messages.filter((m) => m.who === 'buyer').length}>
          <input className="box" name="body" maxLength={1500} aria-label="Your message, as a buyer" placeholder="Hi, is this still available?" autoComplete="off" autoFocus={messages.length > 0} />
          <button className="btn" disabled={!AGENT_ON}>Send</button>
        </Form>
      </section>
    </DashPage>
  );
}
