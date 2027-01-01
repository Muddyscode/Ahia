import { Away } from '@/components/landing/away';
import { Bargain } from '@/components/landing/bargain';
import { Channels } from '@/components/landing/channels';
import { Close } from '@/components/landing/close';
import { Hero } from '@/components/landing/hero';
import { Kept, Leaks } from '@/components/landing/leaks';
import { Questions } from '@/components/landing/questions';
import { Rider } from '@/components/landing/rider';
import { Tap } from '@/components/landing/tap';
import '@/components/landing/landing.css';

export default function LandingPage() {
  return (
    <div className="land">
      <Hero />
      <main className="sheet">
        <Away />
        <Leaks />
        <Kept />
        <Tap />
        <Bargain />
        <Rider />
        <Channels />
        <Questions />
      </main>
      <Close />
    </div>
  );
}
