'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export default function ConnectionStatus() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const refresh = () => setOffline(!navigator.onLine);
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, []);
  return offline ? (
    <div role="status" className="no-print" style={{ padding: '12px 18px', background: 'var(--dk-bg-fff1cb, #fff1cb)', color: 'var(--dk-tx-653300, #653300)' }}>
      <WifiOff size={16} aria-hidden="true"/> Sem conexão. Os dados podem estar desatualizados. Confira a sincronização antes de repetir operações.
    </div>
  ) : null;
}
