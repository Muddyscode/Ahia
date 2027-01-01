import { Away } from '@/components/landing/away';
import { Close } from '@/components/landing/close';
import { Hero } from '@/components/landing/hero';
import { Kept, Leaks } from '@/components/landing/leaks';
import { Sell } from '@/components/landing/sell';
import '@/components/landing/landing.css';

/** This page sells. It says what an owner gets, never how Ahia does it. */
export default function LandingPage() {
  return (
    <div className="land">
      <Hero />
      <main className="sheet">
        <Away />
        <Leaks />
        <Kept />
        <Sell />
      </main>
      <Close />
    </div>
  );
}
