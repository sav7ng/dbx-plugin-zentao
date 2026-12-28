import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { invokeRPC, storageGet, storageSet, waitForHost } from '../bridge/dbx';
import { getMessages, normalizeLocale } from '../i18n/messages';
import type { LocaleKey, Messages } from '../i18n/messages';
import type { ChannelStatus, MessageUnreadCount, Product, Project, UserSummary } from '../types/zentao';

interface WorkbenchContextValue {
  ready: boolean;
  connectionId: string;
  connectionName: string;
  locale: LocaleKey;
  t: Messages;
  isDark: boolean;
  themeTokens: Record<string, string>;
  writeMode: boolean;
  setWriteMode: (enabled: boolean) => void;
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
  remember: (key: string, value: unknown) => Promise<void>;
  recall: <T = unknown>(key: string) => Promise<T | null>;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export const WorkbenchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [connectionId, setConnectionId] = useState('');
  const [connectionName, setConnectionName] = useState('');
  const [locale, setLocale] = useState<LocaleKey>('zh-CN');
  const [isDark, setIsDark] = useState(false);
  const [themeTokens, setThemeTokens] = useState<Record<string, string>>({});
  const [writeMode, setWriteMode] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [status, setStatus] = useState<ChannelStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [pendingExecutionNav, setPendingExecutionNav] = useState<{ projectId: number; executionId: number; taskId?: number } | null>(null);

  const applyTheme = useCallback((appearance?: string, tokens?: Record<string, string>) => {
    const dark = appearance === 'dark';
    setIsDark(dark);
    if (tokens) setThemeTokens(tokens);
    document.documentElement.setAttribute('data-zt-theme', dark ? 'dark' : 'light');
  }, []);

  useEffect(() => {
    let mounted = true;
    waitForHost().then((init) => {
      if (!mounted) return;
      setLocale(normalizeLocale(init.locale));
      applyTheme(init.theme?.appearance, init.theme?.tokens);
      const ctx = init.context || {};
      const cid = String(ctx.connectionId || '');
      setConnectionId(cid);
      setConnectionName(String(ctx.connectionName || 'ZenTao'));
      setReady(true);
    });

    const onEnv = (event: Event) => {
      const detail = (event as CustomEvent<{ locale?: string; theme?: { appearance?: string; tokens?: Record<string, string> } }>).detail;
      if (detail?.locale) setLocale(normalizeLocale(detail.locale));
      if (detail?.theme) applyTheme(detail.theme.appearance, detail.theme.tokens);
    };
    window.addEventListener('dbx-plugin-env', onEnv);

    const offCtx = window.dbxPlugin?.onContext?.((nextCtx) => {
      if (!mounted || !nextCtx) return;
      if (nextCtx.connectionId) setConnectionId(String(nextCtx.connectionId));
      if (nextCtx.connectionName) setConnectionName(String(nextCtx.connectionName));
    });

    return () => {
      mounted = false;
      window.removeEventListener('dbx-plugin-env', onEnv);
      offCtx?.();
    };
  }, [applyTheme]);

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

  const t = useMemo(() => getMessages(locale), [locale]);

  const value = useMemo<WorkbenchContextValue>(
    () => ({
      ready,
      connectionId,
      connectionName,
      locale,
      t,
      isDark,
      themeTokens,
      writeMode,
      setWriteMode,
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
      themeTokens,
      writeMode,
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
