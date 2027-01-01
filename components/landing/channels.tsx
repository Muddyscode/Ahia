import { AppIcon, type AppName } from '@/components/icons';
import { SAMPLE } from '@/lib/sample';

/** Nothing here is open yet, so each app says where it stands. Change a line on the day it opens. */
const APPS: [AppName, string, string][] = [
  ['tg', 'Telegram', 'First'],
  ['wa', 'WhatsApp', 'Next'],
  ['ig', 'Instagram', 'After that'],
  ['fb', 'Facebook', 'After that'],
  ['tt', 'TikTok', 'After that'],
];

export function Channels() {
  return (
    <section className="wrap channels" id="apps">
      <h2>One shop, in every app your buyers already use.</h2>
      <ul className="apps">{APPS.map(([app, name, when]) => <li key={app} className={app}><AppIcon app={app} size={44} /><b>{name}</b><span>{when}</span></li>)}</ul>
      <div className="comments">
        <img src={SAMPLE.adire.photo} alt={SAMPLE.adire.alt} loading="lazy" />
        <div>
          <h3>Later, it answers under your posts too.</h3>
          <p className="said"><b>Amaka</b>How much?</p>
          <p className="said"><b>Chidi</b>Large dey?</p>
          <p className="said me lamp"><b>Ziva Wears</b>₦16,000, and large is in. Tap our link to buy it in the chat.</p>
        </div>
      </div>
      <p className="lead soft-text">Ahia isn’t online yet. We’ll tell you the day each one opens.</p>
    </section>
  );
}
