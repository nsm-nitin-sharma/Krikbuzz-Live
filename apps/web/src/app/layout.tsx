import type { Metadata, Viewport } from 'next';
import { Barlow_Condensed, Instrument_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-barlow-condensed',
  display: 'swap',
});

const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-instrument-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Live cricket match centre',
  description:
    'Broadcast-grade real-time cricket match centre with ball-by-ball replay, live over predictions, moderated fan chat, and grounded match Q&A.',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#0e281d',
  width: 'device-width',
  initialScale: 1,
};

const themeScript = `
(function() {
  try {
    var mode = localStorage.getItem('krikbuzz-theme');
    document.documentElement.setAttribute('data-mode', mode === 'dark' ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-mode', 'light');
  }
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${instrumentSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
