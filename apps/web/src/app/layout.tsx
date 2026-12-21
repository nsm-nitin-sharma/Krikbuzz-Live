import type { Metadata, Viewport } from 'next';
import { Barlow_Condensed, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-barlow-condensed',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Cricket match centre',
  description:
    'Live ball-by-ball cricket match centre with real-time replay, interactive over predictions, moderated fan chat, and grounded match Q&A.',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#f4f4f1',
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
      className={`${barlowCondensed.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
