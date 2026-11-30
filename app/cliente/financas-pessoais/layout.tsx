import type { Metadata, Viewport } from 'next';

// App instalado no celular pelo cliente: nome e manifesto próprios do Privilege Léo,
// separados do app geral da Privilege (que continua usando /manifest.json).
export const metadata: Metadata = {
  title: { absolute: 'Privilege Léo' },
  description: 'Seu assessor financeiro no WhatsApp',
  manifest: '/manifest-leo.json',
  applicationName: 'Privilege Léo',
  appleWebApp: {
    capable: true,
    title: 'Privilege Léo',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  themeColor: '#600000',
};

export default function PrivilegeLeoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
