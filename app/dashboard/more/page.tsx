import Link from 'next/link';
import { Icon, type IconName } from '@/components/icons';
import { DashPage } from '@/components/dash/page';

const PLACES: [string, IconName, string, string][] = [
  ['text', 'chat', 'Text Ahia', 'Run your shop by message'],
  ['try', 'horn', 'Try it', 'Play the buyer and hear it sell'],
  ['teach', 'tick', 'Teach it', 'Answers it should know by heart'],
  ['delivery', 'bike', 'Delivery', 'Your couriers and your charges'],
  ['refunds', 'back', 'Refunds', 'Who asked, and your answer'],
  ['reports', 'chart', 'The week', 'What sold, and how much'],
  ['page-look', 'link', 'Shop page', 'Your colour, your link'],
  ['settings', 'user', 'Settings', 'Chat app, voice and shops'],
];
export default function MorePage() {
  return (
    <DashPage title="Your shop" sub="Set it once. Change it any time.">
      <div className="menu-tiles">
        {PLACES.map(([href, icon, name, sub]) => (
          <Link className="card" key={href} href={`/dashboard/${href}`}><Icon name={icon} size={34} /><span><span className="card-title">{name}</span><span className="muted" style={{ display: 'block' }}>{sub}</span></span></Link>
        ))}
      </div>
    </DashPage>
  );
}
