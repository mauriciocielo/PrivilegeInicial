import { useEffect, useState } from 'react';
import { readPreferences, recordVisit } from '../lib/portal-preferences';

export function usePortalPreferences(userId: string | undefined, role: string, company: string, path: string | null) {
  const key = userId ? 'privilege:nav:' + JSON.stringify([userId, role, company]) : '';
  const [state, setState] = useState(() => ({ key: '', value: readPreferences(null) }));
  useEffect(() => {
    if (!key) return;
    let saved = null;
    try { saved = localStorage.getItem(key); } catch { /* Private browsing */ }
    setState({ key, value: readPreferences(saved) });
  }, [key]);
  useEffect(() => {
    if (!key || !path) return;
    setState(prev => prev.key === key ? { key, value: recordVisit(prev.value, path, role) } : prev);
  }, [key, path, role]);
  useEffect(() => {
    if (key && state.key === key) {
      try { localStorage.setItem(key, JSON.stringify(state.value)); } catch { /* Session only */ }
    }
  }, [key, state]);
  const value = state.key === key ? state.value : readPreferences(null);
  return {
    ...value,
    toggleNight: () => setState({ key, value: { ...value, night: !value.night } }),
    toggleFavorite: (href: string) => {
      const favorites = value.favorites.includes(href)
        ? value.favorites.filter(item => item !== href)
        : [href, ...value.favorites].slice(0, 8);
      setState({ key, value: { ...value, favorites } });
    },
  };
}
