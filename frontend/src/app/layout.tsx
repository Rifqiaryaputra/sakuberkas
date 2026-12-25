import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';
import Script from 'next/script';
import './globals.css';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { ToastProvider } from '@/components/ui/Toast';
import { THEME_STORAGE_KEY } from '@/lib/navigation';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'SakuBerkas — Alat Dokumen, PDF Studio & Generator Pas Foto',
    template: '%s — SakuBerkas',
  },
  description:
    'SakuBerkas menyatukan konversi dokumen, PDF Studio, generator pas foto, dan scan dokumen ke dalam 4 alat utama yang ringkas, privat, dan nyaman dipakai di HP maupun desktop.',
  applicationName: 'SakuBerkas',
  authors: [{ name: 'Rifqi Arya Putra' }],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f8fc' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1117' },
  ],
};

// Applied before hydration so dark mode never flickers on first paint.
const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning className={inter.variable}>
      <head>
        <Script id="theme-init" strategy="beforeInteractive">
          {themeInitScript}
        </Script>
      </head>
      <body className="font-sans bg-canvas-light text-slate-800 dark:bg-canvas-dark dark:text-slate-100 transition-colors duration-200 antialiased min-h-screen flex flex-col overflow-x-hidden">
        <ThemeProvider>
          <ToastProvider>
            <Navbar />
            {children}
            <Footer />
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
