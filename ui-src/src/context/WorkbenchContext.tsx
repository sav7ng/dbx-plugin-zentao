import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { hasExplicitHostTheme, invokeRPC, readHostAppearance, storageGet, storageSet, waitForHost } from '../bridge/dbx';
import { getMessages, normalizeLocale } from '../i18n/messages';
import type { LocaleKey, Messages } from '../i18n/messages';
import type { ChannelStatus, MessageUnreadCount, Product, Project, UserSummary } from '../types/zentao';
import {
  isItemPinned,
  normalizePinnedItems,
  PINNED_STORAGE_KEY,
  removePinnedItem,
  togglePinnedItem,
  type PinnedItem,
  type PinnedItemKind,
  type PinnedItemMeta,
} from '../utils/pinnedItems';

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface PendingBugNav {
  productId?: number;
  bugId: number;
}

export interface PendingStoryNav {
  productId?: number;
  storyId: number;
}

interface WorkbenchContextValue {
  ready: boolean;
  connectionId: string;
  connectionName: string;
  locale: LocaleKey;
  t: Messages;
  isDark: boolean;
  hostAppearance: 'light' | 'dark';
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  themeTokens: Record<string, string>;
  refreshTick: number;
  triggerRefresh: () => void;
  status: ChannelStatus | null;
  statusError: string;
  products: Product[];
  projects: Project[];
  users: UserSummary[];
  unreadMessageCount: number;
  refreshUnreadMessages: () => Promise<void>;
  reloadMeta: () => Promise<void>;
  relogin: () => Promise<void>;
  pendingExecutionNav: { projectId: number; executionId: number; taskId?: number } | null;
  setPendingExecutionNav: (nav: { projectId: number; executionId: number; taskId?: number } | null) => void;
  pendingBugNav: PendingBugNav | null;
  setPendingBugNav: (nav: PendingBugNav | null) => void;
  pendingStoryNav: PendingStoryNav | null;
  setPendingStoryNav: (nav: PendingStoryNav | null) => void;
  globalTaskDetailId: number | null;
  openGlobalTaskDetail: (taskId: number) => void;
  closeGlobalTaskDetail: () => void;
  globalTaskEditId: number | null;
  openGlobalTaskEdit: (taskId: number) => void;
  closeGlobalTaskEdit: () => void;
  pinnedItems: PinnedItem[];
  isPinned: (kind: PinnedItemKind, key: string | number) => boolean;
  togglePin: (item: { kind: PinnedItemKind; key: string | number; label: string; meta?: PinnedItemMeta }) => boolean;
  unpinItem: (kind: PinnedItemKind, key: string | number) => void;
  remember: (key: string, value: unknown) => Promise<void>;
  recall: <T = unknown>(key: string) => Promise<T | null>;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [connectionId, setConnectionId] = useState('');
  const [connectionName, setConnectionName] = useState('');
  const [locale, setLocale] = useState<LocaleKey>('zh-CN');
  const [hostAppearance, setHostAppearance] = useState<'light' | 'dark'>(() => readHostAppearance().appearance);
  const [themeMode, setThemeModeState] = useState<ThemeMode>('auto');
  const [themeTokens, setThemeTokens] = useState<Record<string, string>>({});
  const isDark = themeMode === 'auto' ? hostAppearance === 'dark' : themeMode === 'dark';
  const [refreshTick, setRefreshTick] = useState(0);
  const [status, setStatus] = useState<ChannelStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [pendingExecutionNav, setPendingExecutionNav] = useState<{ projectId: number; executionId: number; taskId?: number } | null>(null);
  const [pendingBugNav, setPendingBugNav] = useState<PendingBugNav | null>(null);
  const [pendingStoryNav, setPendingStoryNav] = useState<PendingStoryNav | null>(null);
  const [globalTaskDetailId, setGlobalTaskDetailId] = useState<number | null>(null);
  const [globalTaskEditId, setGlobalTaskEditId] = useState<number | null>(null);
  const [pinnedItems, setPinnedItems] = useState<PinnedItem[]>([]);
  const pinnedRef = useRef<PinnedItem[]>([]);
  pinnedRef.current = pinnedItems;

  const applyHostTheme = useCallback((explicit?: string | { appearance?: string; tokens?: Record<string, string> }) => {
    const resolved = readHostAppearance(explicit);
    setHostAppearance(resolved.appearance);
    if (resolved.tokens) setThemeTokens(resolved.tokens);
  }, []);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    void storageSet('global:themeMode', mode);
  }, []);

  useEffect(() => {
    const attr = isDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-zt-theme', attr);
    document.documentElement.style.colorScheme = attr;
  }, [isDark]);

  useEffect(() => {
    let mounted = true;
    void storageGet<ThemeMode>('global:themeMode').then((saved) => {
      if (!mounted) return;
      if (saved === 'auto' || saved === 'light' || saved === 'dark') {
        setThemeModeState(saved);
      }
    });

    waitForHost().then((init) => {
      if (!mounted) return;
      setLocale(normalizeLocale(init.locale));
      applyHostTheme(init.theme);
      const ctx = init.context || {};
      const cid = String(ctx.connectionId || '');
      setConnectionId(cid);
      setConnectionName(String(ctx.connectionName || 'ZenTao'));
      setReady(true);
    });

    const onEnv = (event: Event) => {
      const detail = (event as CustomEvent<{
        locale?: string;
        appearance?: string;
        theme?: string | { appearance?: string; tokens?: Record<string, string> };
      }>).detail;
      if (detail?.locale) setLocale(normalizeLocale(detail.locale));
      if (detail?.theme || detail?.appearance) {
        applyHostTheme(detail.theme ?? detail.appearance);
      } else {
        applyHostTheme();
      }
    };
    window.addEventListener('dbx-plugin-env', onEnv);

    const observer = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          if (!mounted) return;
          applyHostTheme();
        })
      : null;
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-dbx-theme', 'class'],
    });

    const offEvent = window.dbxPlugin?.onEvent?.((evt) => {
      if (!mounted || !evt || typeof evt !== 'object') return;
      const rec = evt as {
        locale?: string;
        appearance?: string;
        theme?: string | { appearance?: string; tokens?: Record<string, string> };
        detail?: {
          locale?: string;
          appearance?: string;
          theme?: string | { appearance?: string; tokens?: Record<string, string> };
        };
      };
      const payload = rec.detail || rec;
      if (payload.locale) setLocale(normalizeLocale(payload.locale));
      if (payload.theme || payload.appearance) {
        applyHostTheme(payload.theme ?? payload.appearance);
      }
    });

    const media = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
    const onMediaChange = (e: MediaQueryListEvent) => {
      if (!mounted || hasExplicitHostTheme()) return;
      setHostAppearance(e.matches ? 'dark' : 'light');
    };
    media?.addEventListener?.('change', onMediaChange);

    const offCtx = window.dbxPlugin?.onContext?.((nextCtx) => {
      if (!mounted || !nextCtx) return;
      if (nextCtx.connectionId) setConnectionId(String(nextCtx.connectionId));
      if (nextCtx.connectionName) setConnectionName(String(nextCtx.connectionName));
    });

    return () => {
      mounted = false;
      window.removeEventListener('dbx-plugin-env', onEnv);
      observer?.disconnect();
      media?.removeEventListener?.('change', onMediaChange);
      offEvent?.();
      offCtx?.();
    };
  }, [applyHostTheme]);

  const refreshUnreadMessages = useCallback(async () => {
    if (!connectionId) return;
    try {
      const res = await invokeRPC<MessageUnreadCount>('zentao/messages/unreadCount', { connectionId });
      setUnreadMessageCount(Math.max(0, Number(res?.unreadCount || 0)));
    } catch {
      setUnreadMessageCount(0);
    }
  }, [connectionId]);

  const reloadMeta = useCallback(async () => {
    if (!connectionId) return;
    setStatusError('');
    try {
      const st = await invokeRPC<ChannelStatus>('zentao/status', { connectionId });
      setStatus(st);
      const [prodRes, projRes, userRes, msgRes] = await Promise.allSettled([
        invokeRPC<{ items: Product[] }>('zentao/products/list', { connectionId }),
        invokeRPC<{ items: Project[] }>('zentao/projects/list', { connectionId, page: 1, limit: 100 }),
        invokeRPC<{ items: UserSummary[] }>('zentao/users', { connectionId, page: 1, limit: 200 }),
        invokeRPC<MessageUnreadCount>('zentao/messages/unreadCount', { connectionId }),
      ]);
      if (prodRes.status === 'fulfilled') setProducts(prodRes.value.items || []);
      if (projRes.status === 'fulfilled') setProjects(projRes.value.items || []);
      if (userRes.status === 'fulfilled') setUsers(userRes.value.items || []);
      if (msgRes.status === 'fulfilled') {
        setUnreadMessageCount(Math.max(0, Number(msgRes.value?.unreadCount || 0)));
      } else {
        setUnreadMessageCount(0);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err));
    }
  }, [connectionId]);

  useEffect(() => {
    if (ready && connectionId) {
      void reloadMeta();
    }
  }, [ready, connectionId, refreshTick, reloadMeta]);

  const triggerRefresh = useCallback(() => setRefreshTick((n) => n + 1), []);

  const relogin = useCallback(async () => {
    if (!connectionId) return;
    const st = await invokeRPC<ChannelStatus>('zentao/relogin', { connectionId });
    setStatus(st);
    triggerRefresh();
  }, [connectionId, triggerRefresh]);

  const remember = useCallback(async (key: string, value: unknown) => {
    await storageSet(`${connectionId || 'global'}:${key}`, value);
  }, [connectionId]);

  const recall = useCallback(async <T = unknown>(key: string): Promise<T | null> => {
    return storageGet<T>(`${connectionId || 'global'}:${key}`);
  }, [connectionId]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void recall(PINNED_STORAGE_KEY).then((raw) => {
      if (!active) return;
      const next = normalizePinnedItems(raw);
      pinnedRef.current = next;
      setPinnedItems(next);
    });
    return () => {
      active = false;
    };
  }, [ready, connectionId, recall]);

  const isPinned = useCallback(
    (kind: PinnedItemKind, key: string | number) => isItemPinned(pinnedItems, kind, key),
    [pinnedItems],
  );

  const togglePin = useCallback(
    (item: { kind: PinnedItemKind; key: string | number; label: string; meta?: PinnedItemMeta }) => {
      const res = togglePinnedItem(pinnedRef.current, item);
      pinnedRef.current = res.next;
      setPinnedItems(res.next);
      void remember(PINNED_STORAGE_KEY, res.next);
      return res.pinned;
    },
    [remember],
  );

  const unpinItem = useCallback(
    (kind: PinnedItemKind, key: string | number) => {
      const next = removePinnedItem(pinnedRef.current, kind, key);
      pinnedRef.current = next;
      setPinnedItems(next);
      void remember(PINNED_STORAGE_KEY, next);
    },
    [remember],
  );

  const openGlobalTaskDetail = useCallback((taskId: number) => {
    if (taskId > 0) setGlobalTaskDetailId(taskId);
  }, []);

  const closeGlobalTaskDetail = useCallback(() => setGlobalTaskDetailId(null), []);

  const openGlobalTaskEdit = useCallback((taskId: number) => {
    if (taskId > 0) setGlobalTaskEditId(taskId);
  }, []);

  const closeGlobalTaskEdit = useCallback(() => setGlobalTaskEditId(null), []);

  const t = useMemo(() => getMessages(locale), [locale]);

  const value = useMemo<WorkbenchContextValue>(
    () => ({
      ready,
      connectionId,
      connectionName,
      locale,
      t,
      isDark,
      hostAppearance,
      themeMode,
      setThemeMode,
      themeTokens,
      refreshTick,
      triggerRefresh,
      status,
      statusError,
      products,
      projects,
      users,
      unreadMessageCount,
      refreshUnreadMessages,
      reloadMeta,
      relogin,
      pendingExecutionNav,
      setPendingExecutionNav,
      pendingBugNav,
      setPendingBugNav,
      pendingStoryNav,
      setPendingStoryNav,
      globalTaskDetailId,
      openGlobalTaskDetail,
      closeGlobalTaskDetail,
      globalTaskEditId,
      openGlobalTaskEdit,
      closeGlobalTaskEdit,
      pinnedItems,
      isPinned,
      togglePin,
      unpinItem,
      remember,
      recall,
    }),
    [
      ready,
      connectionId,
      connectionName,
      locale,
      t,
      isDark,
      hostAppearance,
      themeMode,
      setThemeMode,
      themeTokens,
      refreshTick,
      triggerRefresh,
      status,
      statusError,
      products,
      projects,
      users,
      unreadMessageCount,
      refreshUnreadMessages,
      reloadMeta,
      relogin,
      pendingExecutionNav,
      pendingBugNav,
      pendingStoryNav,
      globalTaskDetailId,
      openGlobalTaskDetail,
      closeGlobalTaskDetail,
      globalTaskEditId,
      openGlobalTaskEdit,
      closeGlobalTaskEdit,
      pinnedItems,
      isPinned,
      togglePin,
      unpinItem,
      remember,
      recall,
    ],
  );

  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
};

export function useWorkbench(): WorkbenchContextValue {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return ctx;
}
