import type { Metadata, Viewport } from 'next';
import '@fontsource/anton/400.css';
import '@fontsource-variable/reddit-sans/wght.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Ahia. Your shop is now a chat', template: '%s | Ahia' },
  description:
    'Ahia answers your buyers in the chat apps they already use, agrees a price you allow, takes the payment and sends the rider.',
};
export const viewport: Viewport = { themeColor: '#0C0B0A', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG">
      <body>{children}</body>
    </html>
  );
}
