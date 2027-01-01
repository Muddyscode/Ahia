import { Icon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Empty, Switch } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { naira } from '@/lib/money';
import { myShop } from '@/lib/my-shop';
import { areasOf } from '@/lib/shop-data';
import { addArea, flip, removeArea, saveElsewhere } from '../actions';

export default async function DeliveryPage() {
  const shop = await myShop();
  const areas = await areasOf(shop.id);
  return (
    <DashPage title="Delivery" sub="Your couriers, your charges.">
      <div className="cols">
        <div className="c7 stack">
          <section className="card">
            <h2>Where you deliver</h2>
            {areas.map((a) => (
              <div className="row" key={a.id}><Icon name="bike" /><span className="grow"><b>{a.area}</b><span className="muted">{[a.courier || 'No courier named', a.takes, a.lowest !== null && a.lowest < a.charge ? `not below ${naira(a.lowest)}` : 'no bargaining'].filter(Boolean).join(', ')}</span></span><b>{naira(a.charge)}</b>
                <form action={removeArea}><input type="hidden" name="id" value={a.id} /><button className="btn small soft" aria-label={`Remove ${a.area}`}><Icon name="x" size={18} /></button></form></div>
            ))}
            {!areas.length && <Empty>Nowhere yet.</Empty>}
          </section>
          <section className="card">
            <h2>Add an area</h2>
            <Form action={addArea} key={areas.length}>
              <label className="field">Area<input name="area" maxLength={60} placeholder="Lekki and VI" /></label>
              <div className="two">
                <label className="field">Courier<input name="courier" maxLength={60} placeholder="Musa Express" /></label>
                <label className="field">Charge<input name="charge" inputMode="decimal" placeholder="₦2,500" /></label>
              </div>
              <label className="field">The lowest the rider takes<input name="lowest" inputMode="decimal" placeholder="Empty if it is fixed" /></label>
              <label className="field">How long it takes<input name="takes" maxLength={80} placeholder="Same day if they pay before 2pm" /></label>
              <button className="btn">Add it <Icon name="plus" /></button>
            </Form>
          </section>
        </div>
        <div className="c5 stack">
          <section className="card">
            <div className="between"><h2 style={{ margin: 0 }}>Ahia pays the courier</h2><Switch on={shop.ahia_pays_courier} which="courier" label="Ahia pays the courier" action={flip} /></div>
            <p className="muted" style={{ marginTop: 10 }}>{shop.ahia_pays_courier ? 'The delivery money goes from the order to the courier you named. You do nothing.' : 'The delivery money comes to you, and you pay the courier yourself.'}</p>
          </section>
          <section className="card">
            <div className="between"><h2 style={{ margin: 0 }}>Buyers can pick up</h2><Switch on={shop.pickup} which="pickup" label="Buyers can pick up" action={flip} /></div>
            <p className="muted" style={{ marginTop: 10 }}>{shop.pickup ? `At ${shop.place || 'your shop'}, for free.` : 'Off. Ahia only offers delivery.'}</p>
          </section>
          <section className="card">
            <div className="between"><h2 style={{ margin: 0 }}>Ask me about new areas</h2><Switch on={shop.ask_new_areas} which="areas" label="Ask me about new areas" action={flip} /></div>
            <p className="muted" style={{ marginTop: 10 }}>{shop.ask_new_areas ? 'When a buyer wants delivery somewhere new, Ahia asks you what the rider charges and tells them your answer.' : 'Off. Buyers from elsewhere hear the words below.'}</p>
          </section>
          <section className="card">
            <h2>Everywhere else</h2>
            <Form action={saveElsewhere}>
              <label className="field">What Ahia tells them<textarea name="elsewhere" rows={3} maxLength={300} defaultValue={shop.elsewhere} /></label>
              <button className="btn soft">Save</button>
            </Form>
          </section>
        </div>
      </div>
    </DashPage>
  );
}
