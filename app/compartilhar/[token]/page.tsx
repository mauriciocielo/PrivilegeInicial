import type { Metadata } from 'next';
import CompartilhadoPublicoView from '../../../components/CompartilhadoPublicoView';

export const metadata: Metadata = {
  title: 'Compartilhamento Seguro — Privilege Léo',
  description: 'Visualização compartilhada de agenda ou orçamento.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function CompartilharPublicoPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <CompartilhadoPublicoView token={token} />;
}
