type Preferences = { favorites: string[]; recent: string[]; night: boolean };

function routes(input: unknown, limit: number): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((v): v is string =>
    typeof v === 'string' && /^\/(cliente|consultor)\/[a-z0-9-]+(?:\/despesas)?$/.test(v)
  ))].slice(0, limit);
}

export function readPreferences(raw: string | null): Preferences {
  try {
    const value = JSON.parse(raw || '{}');
    return { favorites: routes(value.favorites, 8), recent: routes(value.recent, 5), night: value.night === true };
  } catch {
    return { favorites: [], recent: [], night: false };
  }
}

export function recordVisit(value: Preferences, path: string, role: string): Preferences {
  if (!path.startsWith('/' + (role === 'administrador' ? 'consultor' : role) + '/')) return value;
  return { ...value, recent: routes([path, ...value.recent], 5) };
}

// Resolve shortcuts exclusively against the current user's filtered menu.
export function shortcuts<T extends { href: string }>(items: T[], paths: string[]): T[] {
  const menu = new Map(items.map(item => [item.href, item]));
  return [...new Set(paths)].flatMap(path => {
    const item = menu.get(path);
    return item ? [item] : [];
  });
}
