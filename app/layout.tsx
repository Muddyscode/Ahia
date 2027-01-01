import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import '@fontsource-variable/reddit-sans/wght.css';
import './globals.css';

/** Both are drawn by Nigerian designers. Ojuju is for headlines and prices, Danfo only for a shop's own sign. */
const ojuju = localFont({ src: './fonts/ojuju.woff2', weight: '200 800', variable: '--ojuju', display: 'swap' });
const danfo = localFont({ src: './fonts/danfo.woff2', variable: '--danfo', display: 'swap', preload: false });

export const metadata: Metadata = {
  title: { default: 'Ahia. Your shop is still open', template: '%s | Ahia' },
  description:
    'Ahia answers every buyer in the chat apps they already use, bargains only as low as you allow, and takes the payment before the rider leaves.',
};
export const viewport: Viewport = { themeColor: '#0B1D3A', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${ojuju.variable} ${danfo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
