export function compareNumber(a?: number | null, b?: number | null): number {
  return (a ?? 0) - (b ?? 0);
}

const textCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function compareText(a?: string | null, b?: string | null): number {
  const sa = (a ?? '').trim();
  const sb = (b ?? '').trim();
  if (!sa && !sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;
  return textCollator.compare(sa, sb);
}

export function compareDate(a?: string | null, b?: string | null): number {
  const normalize = (v?: string | null): string => {
    const s = (v ?? '').trim();
    if (!s || s === '-' || s.startsWith('0000-00-00')) return '';
    return s;
  };
  const da = normalize(a);
  const db = normalize(b);
  if (!da && !db) return 0;
  if (!da) return 1;
  if (!db) return -1;
  return da.localeCompare(db);
}

export function compareRank(order: Record<string, number>) {
  return (a?: string | null, b?: string | null): number =>
    (order[(a ?? '').toLowerCase()] ?? 999) - (order[(b ?? '').toLowerCase()] ?? 999);
}
