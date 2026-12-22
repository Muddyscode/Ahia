import { Icon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Empty } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { myShop } from '@/lib/my-shop';
import { lessonsOf } from '@/lib/shop-data';
import { forget, teach } from '../actions';

export default async function TeachPage() {
  const shop = await myShop();
  const lessons = await lessonsOf(shop.id);
  const unknown = lessons.filter((l) => !l.answer);
  const known = lessons.filter((l) => l.answer);
  return (
    <DashPage title="Teach it once" sub="It remembers for good.">
      <div className="cols">
        <div className="c5 stack">
          {unknown.map((l) => (
            <section className="card deep" key={l.id}>
              <h2>“{l.question}”</h2>
              <Form action={teach}>
                <input type="hidden" name="id" value={l.id} />
                <label className="field">Your answer<textarea name="answer" rows={2} maxLength={600} style={{ color: 'var(--ink)', background: '#fff' }} /></label>
                <button className="btn">Remember this</button>
              </Form>
            </section>
          ))}
          <section className="card">
            <h2>Teach it something</h2>
            <Form action={teach} key={known.length}>
              <label className="field">When a buyer asks<input name="question" maxLength={200} placeholder="Can I return it?" /></label>
              <label className="field">Say<textarea name="answer" rows={3} maxLength={600} placeholder="Yes, within 3 days, if you have not worn it." /></label>
              <button className="btn">Remember this <Icon name="tick" /></button>
            </Form>
          </section>
        </div>
        <section className="card c7">
          <h2>What it knows</h2>
          {known.map((l) => (
            <div className="row" key={l.id}><span className="grow"><b>{l.question}</b><span className="muted">{l.answer}</span></span>
              <form action={forget}><input type="hidden" name="id" value={l.id} /><button className="btn small soft" aria-label={`Forget: ${l.question}`}><Icon name="x" size={18} /></button></form></div>
          ))}
          {!known.length && <Empty>Your stock, prices and delivery are already in. Add the rest here: returns, opening hours, warranty.</Empty>}
        </section>
      </div>
    </DashPage>
  );
}
