import type { Metadata, Viewport } from 'next';
import { Instrument_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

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
  title: 'Krikbuzz Live — Real-time cricket match centre',
  description:
    'Live ball-by-ball cricket telemetry with ordered reconnect replay, over predictions, moderated fan chat, and grounded match Q&A.',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#059669',
  width: 'device-width',
  initialScale: 1,
};

// Zero-flash theme boot script (Light-first Daylight Paper default, Dark Floodlit Pavilion toggle)
const themeScript = `
(function() {
  try {
    var mode = localStorage.getItem('krikbuzz-theme');
    if (mode === 'dark' || mode === 'light') {
      document.documentElement.setAttribute('data-mode', mode);
    } else {
      document.documentElement.setAttribute('data-mode', 'light');
    }
  } catch (e) {
    document.documentElement.setAttribute('data-mode', 'light');
  }
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${instrumentSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
