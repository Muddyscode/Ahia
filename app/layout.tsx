import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import '@fontsource-variable/reddit-sans/wght.css';
import './globals.css';

/** Both are drawn by Nigerian designers. Ojuju is for headlines and prices, Danfo only for a shop's own sign. */
const ojuju = localFont({ src: './fonts/ojuju.woff2', weight: '200 800', variable: '--ojuju', display: 'swap' });
const danfo = localFont({ src: './fonts/danfo.woff2', variable: '--danfo', display: 'swap', preload: false });

export const metadata: Metadata = {
  title: { default: 'Ahia. Your shop runs itself', template: '%s | Ahia' },
  description:
    'When you must go, your shop runs itself. Ahia answers your buyers, closes the sale and collects the money.',
};
export const viewport: Viewport = { themeColor: '#0B1D3A', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${ojuju.variable} ${danfo.variable}`}>
      <body>{children}</body>
    </html>
  );
}
