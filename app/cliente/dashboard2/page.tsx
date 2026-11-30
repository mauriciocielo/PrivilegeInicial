'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { store } from '../../../lib/store';
import DashboardFiscalGeral from '../../../components/DashboardFiscalGeral';

export default function ClienteDashboard2Page() {
  const router = useRouter();

  useEffect(() => {
    const user = store.getCurrentUser();
    const allowed = user?.allowedRoutes || [];
    const somenteFinancasPf =
      user?.role === 'cliente' &&
      allowed.length > 0 &&
      allowed.every((r) => r === '/cliente/financas-pessoais' || r === '/cliente/dashboard3');
    if (somenteFinancasPf) {
      router.replace('/cliente/dashboard3');
    }
  }, [router]);

  return (
    <div className="page-body">
      <DashboardFiscalGeral />
    </div>
  );
}

