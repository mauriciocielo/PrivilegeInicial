'use client';

import { useEffect, useState } from 'react';
import NfseUnificado from '../../../components/NfseUnificado';
import { store } from '../../../lib/store';
import { ehSomenteClinica, ehSomenteConsorcio } from '../../../lib/rotas-modulos';

export default function NfsePage() {
  const [modoPropriaEmpresa, setModoPropriaEmpresa] = useState(false);

  useEffect(() => {
    const routes = store.getCurrentUser()?.allowedRoutes;
    setModoPropriaEmpresa(ehSomenteConsorcio(routes) || ehSomenteClinica(routes));
  }, []);

  return <NfseUnificado modoCliente={modoPropriaEmpresa} />;
}
