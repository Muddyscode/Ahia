import { Icon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Empty, Switch } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { naira } from '@/lib/money';
import { myShop } from '@/lib/my-shop';
import { CHANCES, lowOf, STATES } from '@/lib/delivery';
import { readyFor } from '@/lib/zones';
import { ridersOf } from '@/lib/riders';
import { areasOf, pickupsIn } from '@/lib/shop-data';
import { addArea, addPickup, addReady, changeArea, addRider, flip, linkRider, removeArea, removePickup, removeRider, saveElsewhere, saveState } from '../actions';

export default async function DeliveryPage() {
  const shop = await myShop();
  const [areas, riders, places] = await Promise.all([areasOf(shop.id), ridersOf(shop.id), pickupsIn(shop.id)]);
  const ready = readyFor(shop.state, areas.map((a) => a.area));
  return (
    <DashPage title="Delivery" sub="Your riders, your zones, your prices.">
      <div className="cols">
        <div className="c7 stack">
          <section className="card">
            <h2>Your riders</h2>
            {riders.map((r) => (
              <div className="stack" key={r.id} style={{ overflowWrap: 'anywhere' }}>
                <div className="row"><Icon name="bike" /><span className="grow"><b>{r.name}</b><span className="muted">{[r.phone, r.connected ? 'Gets jobs on Telegram' : 'Not on Telegram yet'].filter(Boolean).join(', ')}</span></span>
                  <form action={removeRider}><input type="hidden" name="id" value={r.id} /><button className="btn small soft" aria-label={`Remove ${r.name}`}><Icon name="x" size={18} /></button></form></div>
                {!r.connected && <Form action={linkRider}><input type="hidden" name="id" value={r.id} /><button className="btn small soft">Get their link</button></Form>}
              </div>
            ))}
            {!riders.length && <Empty>Nobody yet. Add the person who carries your orders.</Empty>}
            <Form action={addRider} key={riders.length}>
              <div className="two">
                <label className="field">Name<input name="name" maxLength={60} placeholder="Musa" /></label>
                <label className="field">Phone<input name="phone" inputMode="tel" maxLength={20} placeholder="0803 000 1111" /></label>
              </div>
              <button className="btn">Add rider <Icon name="plus" /></button>
            </Form>
          </section>
          <section className="card">
            <h2>Where you deliver</h2>
            {areas.map((a) => (
              <div className="row" key={a.id} style={{ flexWrap: 'wrap' }}><Icon name="bike" /><span className="grow"><b>{a.area}</b><span className="muted">{[a.courier || 'No rider yet', a.takes, lowOf(a) === null ? 'fixed price' : `${naira(lowOf(a)!)} with a chance`].filter(Boolean).join(', ')}</span></span><b>{naira(a.charge)}</b>
                <form action={removeArea}><input type="hidden" name="id" value={a.id} /><button className="btn small soft" aria-label={`Remove ${a.area}`}><Icon name="x" size={18} /></button></form>
                <details style={{ flexBasis: '100%' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 600, minHeight: 44, paddingTop: 10 }}>Change it</summary>
                  <Form action={changeArea}>
                    <input type="hidden" name="id" value={a.id} />
                    <label className="field">Places<input name="area" maxLength={120} defaultValue={a.area} /></label>
                    <div className="two">
                      <label className="field">Price<input name="charge" inputMode="decimal" defaultValue={a.charge} /></label>
                      <label className="field">Lowest<input name="lowest" inputMode="decimal" defaultValue={a.lowest ?? ''} placeholder="Empty if it is fixed" /></label>
                    </div>
                    <label className="field">Rider<select name="rider" defaultValue={a.rider_id ?? ''}><option value="">None yet</option>{riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
                    <label className="field">How long it takes<input name="takes" maxLength={80} defaultValue={a.takes} /></label>
                    <button className="btn small">Save</button>
                  </Form>
                </details></div>
            ))}
            {!areas.length && <Empty>Nowhere yet.</Empty>}
          </section>
          {ready.length > 0 && (
            <section className="card">
              <h2>Ready zones for {shop.state}</h2>
              <p className="muted">Put your rider’s price on the ones you deliver to, and leave the rest empty. You can change the names too.</p>
              <Form action={addReady} key={ready.length}>
                {ready.map((z, n) => (
                  <div className="stack" key={z} style={{ gap: 8 }}>
                    <label className="field">Zone {n + 1}<input name={`area${n}`} maxLength={120} defaultValue={z} /></label>
                    <div className="two">
                      <input className="box" name={`charge${n}`} inputMode="decimal" aria-label={`Price for zone ${n + 1}`} placeholder="Price" />
                      <input className="box" name={`lowest${n}`} inputMode="decimal" aria-label={`Lowest for zone ${n + 1}`} placeholder="Lowest" />
                    </div>
                  </div>
                ))}
                <label className="field">Rider<select name="rider" defaultValue={riders[0]?.id ?? ''}>{!riders.length && <option value="">None yet</option>}{riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
                <button className="btn">Add these zones <Icon name="plus" /></button>
              </Form>
            </section>
          )}
          <section className="card">
            <h2>Add a zone</h2>
            <p className="muted">One price for every place in it. Each buyer gets the lowest price {CHANCES} times a month, and pays the normal price after that.</p>
            <Form action={addArea} key={areas.length}>
              <label className="field">Zone<input name="area" maxLength={60} placeholder="Lekki and VI" /></label>
              <div className="two">
                <label className="field">Rider<select name="rider" defaultValue={riders[0]?.id ?? ''}>{!riders.length && <option value="">None yet</option>}{riders.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
                <label className="field">Their price<input name="charge" inputMode="decimal" placeholder="₦2,500" /></label>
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
            <p className="muted" style={{ marginTop: 10 }}>{!shop.pickup ? 'Off. Ahia only offers delivery.' : places.length ? 'Buyers who do not want delivery choose one of these.' : `At ${shop.place || 'your shop'}, for free. Add more places if you have them.`}</p>
            {shop.pickup && places.map((p) => (
              <div className="row" key={p.id}><Icon name="shop" /><span className="grow"><b>{p.name}</b><span className="muted">{p.address}</span></span>
                <form action={removePickup}><input type="hidden" name="id" value={p.id} /><button className="btn small soft" aria-label={`Remove ${p.name}`}><Icon name="x" size={18} /></button></form></div>
            ))}
            {shop.pickup && <Form action={addPickup} key={places.length}>
              <label className="field">Place<input name="name" maxLength={60} placeholder="Mile 1 shop" /></label>
              <label className="field">Address<input name="address" maxLength={200} placeholder="12 Ikwerre Road, beside the bank" /></label>
              <button className="btn soft">Add a place</button>
            </Form>}
          </section>
          <section className="card">
            <h2>Your state</h2>
            <p className="muted">Ahia delivers only inside it. Buyers in another state can pick up.</p>
            <Form action={saveState}>
              <label className="field">State<select name="state" defaultValue={shop.state}><option value="">Not chosen</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <button className="btn soft">Save</button>
            </Form>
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
