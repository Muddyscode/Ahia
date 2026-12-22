import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { AppIcon, Icon, Mark } from '@/components/icons';
import { Form, PhotoInput } from '@/components/ui/form';
import '@/components/ui/ui.css';
import { currentOwner } from '@/lib/auth';
import { APP_NAMES } from '@/lib/chats';
import { SHOPS_OPEN } from '@/lib/env';
import { naira } from '@/lib/money';
import { shopsOf } from '@/lib/my-shop';
import { itemsOf, leftOf } from '@/lib/shop-data';
import { addFirstItem, goodsDone, openShop, saveApp, saveLowest, saveShop, saveVoice } from './actions';
import { SignIn } from './sign-in';
import './open.css';

export const metadata: Metadata = { title: 'Open your shop' };

const STEPS = [
  ['Open your shop tonight', 'market'],
  ['What do we call it?', 'market'],
  ['Show us what you sell', 'red'],
  ['How low can it go?', 'red'],
  ['How should it sound?', 'ink'],
  ['Where are your buyers?', 'ink'],
  ['Where do we pay you?', 'ink'],
] as const;
const SELLS = ['Clothes and shoes', 'Food', 'Phones and gadgets', 'Beauty', 'Something else'];
const VOICES = [
  ['friendly', 'Friendly', 'Hello! Yes, we have it in 43. Where should we bring it?'],
  ['direct', 'Straight to the point', 'Yes, 43 is in. Where to?'],
  ['polished', 'Polished', 'Good afternoon. Yes, size 43 is available. Where would you like it delivered?'],
];

export default async function OpenPage({ searchParams }: { searchParams: Promise<{ step?: string; another?: string }> }) {
  await connection(); // Whether shops can open depends on the running site, not on the build.
  if (!SHOPS_OPEN) return <OpeningSoon />;
  const { step: wanted, another } = await searchParams;
  const owner = await currentOwner();
  const shops = owner ? await shopsOf(owner.id) : [];
  const shop = shops.find((s) => !s.opened_at);
  if (shops.length && !shop && !another) redirect('/dashboard');

  const reached = !owner ? 0 : shop ? shop.setup_step : 1;
  const step = Math.min(reached, Math.max(owner ? 1 : 0, wanted && /^\d$/.test(wanted) ? Number(wanted) : reached));
  const [title, scene] = STEPS[step];
  const items = shop ? await itemsOf(shop.id) : [];

  const buttons = (label: string) => (
    <div className="acts">
      {step > 1 && <Link className="btn soft" href={`/open?step=${step - 1}`}>Back</Link>}
      <button className="btn go">{label} <Icon name="arrow" /></button>
    </div>
  );

  return (
    <main className="ui open-page">
      <div className={`open-scene ${scene}`}>
        <div className="open-top"><Link className="logo" href="/"><Mark />Ahia</Link><b>{step + 1} of {STEPS.length}</b></div>
        <h1 key={step}>{title}</h1>
        <div className="climb" aria-hidden="true">{STEPS.map((_, i) => <i key={i} className={i < step ? 'done' : i === step ? 'now' : ''} style={{ '--n': i } as React.CSSProperties} />)}</div>
      </div>
      <div className="open-form" key={step}>
        {step === 0 && <SignIn />}

        {step === 1 && (
          <Form action={saveShop}>
            <label className="field">Shop name<input name="name" defaultValue={shop?.name} maxLength={40} placeholder="Ziva Wears" /></label>
            <div className="field" role="group" aria-label="What do you sell?">What do you sell?
              <div className="pick" style={{ marginTop: 7 }}>
                {SELLS.map((s) => <label key={s}><input type="checkbox" name="sells" value={s} defaultChecked={shop?.sells.includes(s)} /><span>{s}</span></label>)}
              </div>
            </div>
            <label className="field">Where are you?<input name="place" defaultValue={shop?.place} maxLength={80} placeholder="Surulere, Lagos" /></label>
            {buttons('Continue')}
          </Form>
        )}

        {step === 2 && (
          <>
            {items.length > 0 && (
              <div className="rows">
                {items.map((i) => (
                  <div className="row" key={i.id}>
                    {i.photo ? <img className="thumb" src={i.photo} alt="" /> : <span className="thumb"><Icon name="box" /></span>}
                    <div className="grow"><b>{i.name}</b><span className="muted">{leftOf(i)} in stock</span></div>
                    <b>{naira(i.price)}</b>
                  </div>
                ))}
              </div>
            )}
            <Form action={addFirstItem} key={items.length}>
              <div className="add-item">
                <PhotoInput />
                <div className="stack tight">
                  <label className="field">Item<input name="name" placeholder="White sneakers" maxLength={80} /></label>
                  <label className="field">Price<input name="price" inputMode="decimal" placeholder="₦20,000" /></label>
                </div>
              </div>
              <label className="field">Sizes and how many<input name="sizes" placeholder="40:2, 41:1, 43:3" autoCapitalize="off" />
                <span className="muted">No sizes? Leave this empty and fill in the next box.</span>
              </label>
              <label className="field">How many do you have?<input name="count" inputMode="numeric" placeholder="5" /></label>
              <button className="btn soft"><Icon name="plus" />{items.length ? 'Add another item' : 'Add this item'}</button>
            </Form>
            <Form action={goodsDone}>{buttons('Continue')}</Form>
          </>
        )}

        {step === 3 && (
          <Form action={saveLowest}>
            <p className="lead-in">Buyers will bargain. Ahia stops where you tell it to, and never shows them this price.</p>
            {items.map((i) => (
              <label className="low-row" key={i.id}>
                <span className="grow"><b>{i.name}</b><span className="muted">Selling at {naira(i.price)}</span></span>
                <input className="box" name={`lowest-${i.id}`} inputMode="decimal" defaultValue={naira(i.lowest)} aria-label={`Lowest price for ${i.name}`} />
              </label>
            ))}
            <div className="field" role="group" aria-label="If you send the wrong item">If you send the wrong item
              <div className="pick" style={{ marginTop: 7 }}>
                {[['refund', 'Give the money back'], ['exchange', 'Exchange it']].map(([v, t]) => (
                  <label key={v}><input type="radio" name="wrong" value={v} defaultChecked={shop!.refund_wrong_item === v} /><span>{t}</span></label>
                ))}
              </div>
            </div>
            {buttons('Continue')}
          </Form>
        )}

        {step === 4 && (
          <Form action={saveVoice}>
            <p className="lead-in">It speaks as your shop. Pick the one that sounds like you.</p>
            <div className="pick tall">
              {VOICES.map(([v, t, line]) => (
                <label key={v}><input type="radio" name="voice" value={v} defaultChecked={shop!.voice === v} /><span>{t}<em>“{line}”</em></span></label>
              ))}
            </div>
            <p className="muted">When a buyer writes in Pidgin, it answers in Pidgin.</p>
            {buttons('Continue')}
          </Form>
        )}

        {step === 5 && (
          <Form action={saveApp}>
            <p className="lead-in">Your shop link opens this app. You can change it any time.</p>
            <div className="pick" role="group" aria-label="Chat app">
              {(['wa', 'tg', 'ig'] as const).map((a) => (
                <label key={a}><input type="radio" name="app" value={a} defaultChecked={shop!.chat_app === a} /><span><AppIcon app={a} />{APP_NAMES[a]}</span></label>
              ))}
            </div>
            <label className="field">Number or username<input name="handle" defaultValue={shop!.chat_handle} placeholder="0803 555 0142 or @zivawears" autoCapitalize="off" />
              <span className="muted">On WhatsApp, use a number just for the shop. Your own WhatsApp stays yours.</span>
            </label>
            {buttons('Continue')}
          </Form>
        )}

        {step === 6 && (
          <Form action={openShop}>
            <p className="lead-in">Buyers pay through Ahia. It lands with you the same day.</p>
            <label className="field">Bank<input name="bank" defaultValue={shop!.bank_name} placeholder="GTBank" /></label>
            <label className="field">Account number<input name="number" inputMode="numeric" defaultValue={shop!.bank_number} placeholder="0123456789" maxLength={14} /></label>
            <label className="field">Name on the account<input name="holder" defaultValue={shop!.bank_holder} /></label>
            <p className="card">Opening is free. When you sell, we keep 2% of the goods, never less than ₦100 or more than ₦5,000. The payment company’s charge is separate.</p>
            {buttons('Open my shop')}
          </Form>
        )}
      </div>
    </main>
  );
}

function OpeningSoon() {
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
