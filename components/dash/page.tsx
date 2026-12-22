import { cookies } from 'next/headers';
import '@/components/ui/ui.css';
import { Shell } from './shell';
import './dash.css';

/** Night in Lagos, unless the owner chose a sky themselves. */
export async function isNight() {
  const chosen = (await cookies()).get('ahia_sky')?.value;
  if (chosen) return chosen === 'night';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Lagos' }).format(new Date()));
  return hour >= 19 || hour < 6;
}

type Props = Omit<React.ComponentProps<typeof Shell>, 'night'>;
export async function DashPage(props: Props) {
  return <Shell night={await isNight()} {...props} />;
}
