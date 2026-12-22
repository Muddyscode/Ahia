import { Channels } from '@/components/landing/channels';
import { FakeAlert } from '@/components/landing/fake-alert';
import { Footer } from '@/components/landing/footer';
import { GoodsShelf } from '@/components/landing/goods-shelf';
import { Hero } from '@/components/landing/hero';
import { Owner } from '@/components/landing/owner';
import { Questions } from '@/components/landing/questions';
import '@/components/landing/landing.css';
import '@/components/item.css';

export default function LandingPage() {
  return (
    <>
      <main>
        <Hero />
        <FakeAlert />
        <Channels />
        <Owner />
        <GoodsShelf />
        <Questions />
      </main>
      <Footer />
    </>
  );
}
