import Link from 'next/link';
import { AppIcon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Switch } from '@/components/dash/parts';
import { Form } from '@/components/ui/form';
import { APP_NAMES } from '@/lib/chats';
import { myShop, shopsOf } from '@/lib/my-shop';
import { flip, leave, saveSettings, switchShop } from '../actions';

export default async function SettingsPage() {
  const shop = await myShop();
  const shops = await shopsOf(shop.owner_id);
  return (
    <DashPage title="Settings" sub="Your chat app, your voice, your shops.">
      <div className="cols">
        <section className="card">
          <h2>Where buyers find you</h2>
          <Form action={saveSettings}>
            <div className="pick" role="group" aria-label="Chat app">{(['wa', 'tg', 'ig'] as const).map((a) => <label key={a}><input type="radio" name="app" value={a} defaultChecked={shop.chat_app === a} /><span><AppIcon app={a} />{APP_NAMES[a]}</span></label>)}</div>
            <label className="field">Number or username<input name="handle" defaultValue={shop.chat_handle} autoCapitalize="off" /></label>
            <div className="field" role="group" aria-label="How it sounds">How it sounds
              <div className="pick" style={{ marginTop: 7 }}>{[['friendly', 'Friendly'], ['direct', 'Straight to the point'], ['polished', 'Polished']].map(([v, t]) => <label key={v}><input type="radio" name="voice" value={v} defaultChecked={shop.voice === v} /><span>{t}</span></label>)}</div>
            </div>
            <button className="btn">Save</button>
          </Form>
        </section>
        <div className="stack">
          <section className="card">
            <div className="between"><h2 style={{ margin: 0 }}>Shop is open</h2><Switch on={!shop.paused_at} which="pause" label="Shop is open" action={flip} /></div>
            <p className="muted" style={{ marginTop: 10 }}>{shop.paused_at ? 'Closed. Your page says so, and nobody can buy.' : 'Turn this off when you travel or need a break.'}</p>
          </section>
          <section className="card">
            <h2>Your shops</h2>
            {shops.map((s) => (
              <div className="row" key={s.id}><span className="face-tile">{s.name.slice(0, 2).toUpperCase()}</span><span className="grow"><b>{s.name}</b><span className="muted">{s.sells.join(', ')}</span></span>
                {s.id === shop.id ? <span className="tag k">You are here</span> : s.opened_at ? <form action={switchShop}><input type="hidden" name="id" value={s.id} /><button className="btn small soft">Go there</button></form> : <Link className="btn small soft" href="/open">Finish setup</Link>}</div>
            ))}
            <Link className="btn soft" href="/open?another=1" style={{ marginTop: 12 }}>Open another shop</Link>
          </section>
          <form action={leave}><button className="btn soft">Sign out</button></form>
        </div>
      </div>
    </DashPage>
  );
}
