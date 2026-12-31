import { describe, expect, it } from 'vitest';
import {
  isItemPinned,
  normalizePinnedItems,
  removePinnedItem,
  togglePinnedItem,
  updatePinnedItemLabel,
} from './pinnedItems';

describe('pinnedItems helpers', () => {
  it('toggles pinning on and off and prepends newest item', () => {
    const step1 = togglePinnedItem(
      [],
      { kind: 'execution', key: 12, label: 'Sprint 12', meta: { projectId: 3, executionId: 12 } },
      100,
    );
    expect(step1.pinned).toBe(true);
    expect(step1.next).toHaveLength(1);
    expect(step1.next[0].key).toBe('12');
    expect(step1.next[0].meta).toEqual({ projectId: 3, executionId: 12 });
    expect(isItemPinned(step1.next, 'execution', 12)).toBe(true);
    expect(isItemPinned(step1.next, 'execution', '12')).toBe(true);

    const step2 = togglePinnedItem(
      step1.next,
      { kind: 'task', key: 501, label: 'Fix auth timeout', meta: { executionId: 12 } },
      200,
    );
    expect(step2.pinned).toBe(true);
    expect(step2.next[0].kind).toBe('task');
    expect(step2.next[0].key).toBe('501');

    const step3 = togglePinnedItem(
      step2.next,
      { kind: 'execution', key: '12', label: 'Sprint 12' },
      300,
    );
    expect(step3.pinned).toBe(false);
    expect(step3.next).toHaveLength(1);
    expect(isItemPinned(step3.next, 'execution', 12)).toBe(false);
  });

  it('removes items strictly by kind + key', () => {
    const initial = [
      { kind: 'task' as const, key: '88', label: 'Task 88', pinnedAt: 1 },
      { kind: 'bug' as const, key: '88', label: 'Bug 88', pinnedAt: 2 },
    ];
    const next = removePinnedItem(initial, 'task', 88);
    expect(next).toEqual([{ kind: 'bug', key: '88', label: 'Bug 88', pinnedAt: 2 }]);
  });

  it('sanitizes malformed persisted payloads, meta fields, and duplicates', () => {
    const normalized = normalizePinnedItems([
      null,
      'invalid',
      { kind: 'other', key: 'x' },
      { kind: 'task', key: '   ' },
      { kind: 'task', key: 101, label: '', meta: { projectId: -1, executionId: '7', productId: 'bad' } },
      { kind: 'task', key: '101', label: 'Duplicate' },
      { kind: 'story', key: '20', label: 'Checkout flow', meta: { productId: 5 }, pinnedAt: 42 },
    ]);
    expect(normalized).toEqual([
      { kind: 'task', key: '101', label: '101', meta: { executionId: 7 }, pinnedAt: 0 },
      { kind: 'story', key: '20', label: 'Checkout flow', meta: { productId: 5 }, pinnedAt: 42 },
    ]);
    expect(normalizePinnedItems(undefined)).toEqual([]);
  });

  it('updates label and merges meta without touching other entries', () => {
    const initial = [
      { kind: 'task' as const, key: '10', label: 'Old', meta: { executionId: 2 }, pinnedAt: 1 },
      { kind: 'bug' as const, key: '10', label: 'Bug Old', meta: { productId: 1 }, pinnedAt: 2 },
    ];
    const next = updatePinnedItemLabel(initial, 'task', 10, 'New Title', { projectId: 4 });
    expect(next[0]).toEqual({
      kind: 'task',
      key: '10',
      label: 'New Title',
      meta: { executionId: 2, projectId: 4 },
      pinnedAt: 1,
    });
    expect(next[1]).toEqual(initial[1]);
  });
});
