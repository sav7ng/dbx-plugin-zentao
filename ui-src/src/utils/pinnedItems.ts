export type PinnedItemKind = 'execution' | 'task' | 'bug' | 'story';

export interface PinnedItemMeta {
  projectId?: number;
  executionId?: number;
  productId?: number;
}

export interface PinnedItem {
  kind: PinnedItemKind;
  key: string;
  label: string;
  meta?: PinnedItemMeta;
  pinnedAt: number;
}

export const PINNED_STORAGE_KEY = 'pinned:items:v1';

const VALID_KINDS = new Set<PinnedItemKind>(['execution', 'task', 'bug', 'story']);

function normalizeKey(key: string | number): string {
  if (typeof key === 'number') {
    return Number.isFinite(key) && key > 0 ? String(Math.trunc(key)) : '';
  }
  if (typeof key === 'string') {
    return key.trim();
  }
  return '';
}

function toPositiveInt(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    return Math.trunc(v);
  }
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.trim());
    if (Number.isFinite(n) && n > 0) return Math.trunc(n);
  }
  return undefined;
}

function normalizeMeta(raw: unknown): PinnedItemMeta | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const projectId = toPositiveInt(rec.projectId);
  const executionId = toPositiveInt(rec.executionId);
  const productId = toPositiveInt(rec.productId);
  if (!projectId && !executionId && !productId) return undefined;
  return {
    ...(projectId ? { projectId } : {}),
    ...(executionId ? { executionId } : {}),
    ...(productId ? { productId } : {}),
  };
}

export function normalizePinnedItems(raw: unknown): PinnedItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PinnedItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<PinnedItem>;
    if (!rec.kind || !VALID_KINDS.has(rec.kind)) continue;
    const key = normalizeKey(rec.key as string | number);
    if (!key) continue;
    const id = `${rec.kind}:${key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label = typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : key;
    const pinnedAt = typeof rec.pinnedAt === 'number' && Number.isFinite(rec.pinnedAt) ? rec.pinnedAt : 0;
    const meta = normalizeMeta(rec.meta);
    out.push({
      kind: rec.kind,
      key,
      label,
      ...(meta ? { meta } : {}),
      pinnedAt,
    });
  }
  return out;
}

export function isItemPinned(list: PinnedItem[], kind: PinnedItemKind, key: string | number): boolean {
  const k = normalizeKey(key);
  if (!k) return false;
  return list.some((item) => item.kind === kind && item.key === k);
}

export function togglePinnedItem(
  list: PinnedItem[],
  target: { kind: PinnedItemKind; key: string | number; label: string; meta?: PinnedItemMeta },
  now = Date.now(),
): { next: PinnedItem[]; pinned: boolean } {
  const key = normalizeKey(target.key);
  if (!key) return { next: list, pinned: false };
  const exists = isItemPinned(list, target.kind, key);
  if (exists) {
    return {
      next: list.filter((it) => !(it.kind === target.kind && it.key === key)),
      pinned: false,
    };
  }
  const label = target.label.trim() || key;
  const meta = normalizeMeta(target.meta);
  return {
    next: [
      {
        kind: target.kind,
        key,
        label,
        ...(meta ? { meta } : {}),
        pinnedAt: now,
      },
      ...list,
    ],
    pinned: true,
  };
}

export function removePinnedItem(list: PinnedItem[], kind: PinnedItemKind, key: string | number): PinnedItem[] {
  const k = normalizeKey(key);
  if (!k) return list;
  return list.filter((it) => !(it.kind === kind && it.key === k));
}

export function updatePinnedItemLabel(
  list: PinnedItem[],
  kind: PinnedItemKind,
  key: string | number,
  label: string,
  meta?: PinnedItemMeta,
): PinnedItem[] {
  const k = normalizeKey(key);
  if (!k) return list;
  const nextLabel = label.trim() || k;
  const nextMeta = normalizeMeta(meta);
  let changed = false;
  const out = list.map((it) => {
    if (it.kind !== kind || it.key !== k) return it;
    const mergedMeta = nextMeta ? { ...(it.meta || {}), ...nextMeta } : it.meta;
    if (it.label === nextLabel && JSON.stringify(it.meta || {}) === JSON.stringify(mergedMeta || {})) {
      return it;
    }
    changed = true;
    return {
      ...it,
      label: nextLabel,
      ...(mergedMeta ? { meta: mergedMeta } : {}),
    };
  });
  return changed ? out : list;
}
