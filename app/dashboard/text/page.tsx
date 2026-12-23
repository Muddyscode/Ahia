import { AppIcon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Empty } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { KeepFresh } from '@/components/ui/fresh';
import { AGENT_ON } from '@/lib/agent/gemini';
import { run } from '@/lib/db';
import { myShop } from '@/lib/my-shop';
import { ownerMessages } from '@/lib/owner/chat';
import { REPORT_HOURS } from '@/lib/owner/rules';
import { botName } from '@/lib/telegram-api';
import { connectOwner, disconnectOwner, saveReportHour, textAhia } from '../actions';

const EXAMPLES = ['How was today?', 'Close the shop until I say so', 'What is about to finish?'];

export default async function TextPage() {
  const shop = await myShop();
  const [messages, [chat], bot] = await Promise.all([
    ownerMessages(shop.owner_id), run<{ telegram: string | null; report_hour: number }>('select telegram, report_hour from owner_chats where owner_id = $1', [shop.owner_id]), botName()]);
  return (
    <DashPage title="Text Ahia" sub="Say it like you would to a person.">
      <KeepFresh />
      <div className="cols">
        <section className="card c7 practice">
          <div className="talk">
            {messages.map((m) => (
              <div key={m.id} className={`bubble ${m.who === 'owner' ? 'owner' : 'buyer'}`}>{m.body}<small>{m.failed ? `${m.time}, did not reach your Telegram` : m.time}</small></div>
            ))}
            {!messages.length && <Empty>{AGENT_ON ? 'Change a price. Say what you sold in the market. Ask how today went.' : 'Ahia needs its Google key before it can talk. Everything else is ready.'}</Empty>}
          </div>
          <Form action={textAhia} className="write" key={messages.filter((m) => m.who === 'owner').length}>
            <input className="box" name="body" maxLength={1500} aria-label="Your message to Ahia" placeholder="Sold two of them today" autoComplete="off" autoFocus={messages.length > 0} />
            <button className="btn" disabled={!AGENT_ON}>Send</button>
          </Form>
          {!messages.length && AGENT_ON && <Form action={textAhia} className="acts" key="examples">{EXAMPLES.map((e) => <button key={e} className="btn small soft" name="body" value={e}>{e}</button>)}</Form>}
        </section>
        <div className="c5 stack">
          <section className="card">
            <h2>On your phone</h2>
            {chat?.telegram ? (
              <div className="row"><AppIcon app="tg" /><span className="grow"><b>Telegram is connected</b><span className="muted">Alerts and reports go there.</span></span><form action={disconnectOwner}><button className="btn small soft">Disconnect</button></form></div>
            ) : bot ? (
              <Form action={connectOwner}><p className="muted">Then you can run the shop from anywhere. The link works once, for you only, for 10 minutes.</p><button className="btn">Connect my Telegram</button></Form>
            ) : <Empty>Telegram is not switched on yet. Until then, write here.</Empty>}
          </section>
          <section className="card">
            <h2>Your day, told</h2>
            <Form action={saveReportHour}>
              <label className="field">Send my report at<select name="hour" defaultValue={chat?.report_hour ?? 21}>{REPORT_HOURS.map((h) => <option key={h} value={h}>{h - 12} in the evening</option>)}</select></label>
              <button className="btn soft">Save</button>
            </Form>
          </section>
          <section className="card">
            <h2>When it writes first</h2>
            <p className="muted">Only when a buyer is waiting for your answer, a refund needs your decision, or a chat gets stuck.</p>
          </section>
        </div>
      </div>
    </DashPage>
  );
}
