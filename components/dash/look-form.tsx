'use client';
import { useState } from 'react';
import { saveLook } from '@/app/dashboard/actions';
import { Form } from '@/components/ui/form';
import { COLOURS, type Colour, type Shop } from '@/lib/shops';

/** The preview changes as you type and tap. Nothing reaches buyers until it is saved. */
export function LookForm({ shop, photo }: { shop: Shop; photo: string | null }) {
  const [look, setLook] = useState(shop);
  const c = COLOURS[look.colour];
  const [copied, setCopied] = useState('');
  const copy = async () => {
    const link = `${location.origin}/shop/${shop.slug}`;
    setCopied(await navigator.clipboard.writeText(link).then(() => 'Copied. Paste it in your bio or your status.', () => link));
  };
  return (
    <div className="cols">
      <div className="c5 stack">
        <section className="card">
          <Form action={saveLook}>
            <div className="field" role="group" aria-label="Your colour">Your colour
              <div className="pick swatches" style={{ marginTop: 12, gap: 10 }}>
                {(Object.keys(COLOURS) as Colour[]).map((k) => (
                  <label key={k}><input type="radio" name="colour" value={k} aria-label={COLOURS[k].name} checked={look.colour === k} onChange={() => setLook({ ...look, colour: k })} /><span style={{ '--x': COLOURS[k].main } as React.CSSProperties} /></label>
                ))}
              </div>
            </div>
            <label className="field">Shop name<input name="name" maxLength={40} value={look.name} onChange={(e) => setLook({ ...look, name: e.target.value })} /></label>
            <label className="field">One line about you<input name="line" maxLength={120} value={look.line} placeholder="Shoes, knits and phones from Surulere." onChange={(e) => setLook({ ...look, line: e.target.value })} /></label>
            <button className="btn">Save</button>
          </Form>
        </section>
        <section className="card">
          <h2>Your link</h2>
          <p className="box">/shop/{shop.slug}</p>
          <div className="acts" style={{ marginTop: 14 }}><button className="btn" onClick={copy}>Copy link</button><a className="btn soft" href={`/shop/${shop.slug}`}>See it</a></div>
          <p className="say" role="status">{copied}</p>
        </section>
      </div>
      <div className="look c7" style={{ background: photo ? `linear-gradient(${c.main} 25%, ${c.main}00 70%), url(${photo}) center / cover` : `linear-gradient(${c.main}, ${c.deep})` }} aria-label="Preview"><h2>{look.name || 'Your shop'}</h2><p className="lead">{look.line}</p></div>
    </div>
  );
}
