import type { Metadata, Viewport } from 'next';
// Inter: desenhada para tela, mais legível em textos pequenos, tabelas e valores.
import { inter as fontMain } from './fonts';

import './globals.css';
import './tema-escuro-cores.css';
import Providers from '../components/Providers'
const SITE_TITLE = 'Privilege Contabilidade e Consultoria — Francisco Beltrão, PR';
// Meta description enxuta (~151 caracteres) alinhada aos serviços buscados localmente
const SITE_DESC =
  'Contabilidade consultiva e BPO financeiro em Francisco Beltrão, PR. Abertura de empresas, fiscal, folha, planejamento tributário e agronegócio (LCDPR).';



export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL('https://privilegecontabilidade.cnt.br'),
  title: {
    default: SITE_TITLE,
    template: '%s | Privilege',
  },
  description: SITE_DESC,
  manifest: '/manifest.json',
  keywords: [
    'contabilidade Francisco Beltrão',
    'contador Francisco Beltrão',
    'escritório de contabilidade Francisco Beltrão PR',
    'BPO financeiro Francisco Beltrão',
    'planejamento tributário Paraná',
    'abertura de empresa Francisco Beltrão',
    'contabilidade agronegócio LCDPR',
    'contabilidade consultiva',
  ],
  authors: [{ name: 'Privilege Contabilidade e Consultoria' }],
  creator: 'Privilege Contabilidade',
  publisher: 'Privilege Contabilidade',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    url: 'https://privilegecontabilidade.cnt.br',
    siteName: 'Privilege Contabilidade e Consultoria',
    title: SITE_TITLE,
    description: SITE_DESC,
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESC,
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
      },
    ],
  },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? {
        verification: {
          google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
        },
      }
    : {}),
  other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? {'msvalidate.01':process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION}: {},
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const googleClientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || 'UNCONFIGURED_CLIENT_ID').trim();
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={fontMain.className} suppressHydrationWarning>
        <Providers googleClientId={googleClientId}>{children}</Providers>
      </body>
    </html>
  );
}
