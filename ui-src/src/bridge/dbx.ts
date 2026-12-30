import { inferAppearanceFromTokens } from '../theme/theme';

export interface DBXThemePayload {
  appearance: 'light' | 'dark';
  tokens?: Record<string, string>;
}

interface DBXStorage {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove?(key: string): Promise<void>;
}

interface DBXPluginAPI {
  ready: Promise<void>;
  context?: Record<string, unknown>;
  locale?: string;
  theme?: DBXThemePayload;
  capabilities?: Record<string, boolean>;
  storage?: DBXStorage;
  openUrl?: (url: string) => Promise<{ opened: boolean }>;
  clipboard?: { writeText?: (text: string) => Promise<void> };
  onContext?: (fn: (ctx: Record<string, unknown>) => void) => () => void;
  onEvent?: (fn: (event: unknown) => void) => () => void;
  invoke: <T = unknown>(method: string, params?: Record<string, unknown>, opts?: { timeoutMs?: number }) => Promise<T>;
}

declare global {
  interface Window {
    dbxPlugin?: DBXPluginAPI;
  }
}

export function getBridge(): DBXPluginAPI | undefined {
  return window.dbxPlugin;
}

function normalizeAppearance(raw?: string): 'light' | 'dark' | null {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'dark') return 'dark';
  if (v === 'light') return 'light';
  return null;
}

export function hasExplicitHostTheme(): boolean {
  if (normalizeAppearance(window.dbxPlugin?.theme?.appearance)) return true;
  if (normalizeAppearance(document.documentElement.dataset.dbxTheme)) return true;
  if (normalizeAppearance(document.documentElement.getAttribute('data-dbx-theme') || undefined)) return true;
  if (inferAppearanceFromTokens(window.dbxPlugin?.theme?.tokens)) return true;
  return false;
}

function readComputedHostTokens(): Record<string, string> | undefined {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return undefined;
  const style = getComputedStyle(document.documentElement);
  const bg = style.getPropertyValue('--color-background').trim();
  const card = style.getPropertyValue('--color-card').trim();
  if (!bg && !card) return undefined;
  return {
    ...(bg ? { '--color-background': bg } : {}),
    ...(card ? { '--color-card': card } : {}),
  };
}

export function readHostAppearance(
  explicit?: string | { appearance?: string; tokens?: Record<string, string> },
): DBXThemePayload {
  const explicitAppearance = typeof explicit === 'string' ? explicit : explicit?.appearance;
  const explicitTokens = typeof explicit === 'object' && explicit ? explicit.tokens : undefined;
  const tokens = explicitTokens || window.dbxPlugin?.theme?.tokens;
  const inferred = inferAppearanceFromTokens(tokens) || inferAppearanceFromTokens(readComputedHostTokens());

  const detected =
    normalizeAppearance(explicitAppearance) ||
    normalizeAppearance(window.dbxPlugin?.theme?.appearance) ||
    normalizeAppearance(document.documentElement.dataset.dbxTheme) ||
    normalizeAppearance(document.documentElement.getAttribute('data-dbx-theme') || undefined) ||
    (document.documentElement.classList.contains('dark') ? 'dark' : null) ||
    inferred ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light');

  return { appearance: detected, tokens };
}

export async function waitForHost(): Promise<{
  context: Record<string, unknown>;
  locale: string;
  theme: DBXThemePayload;
}> {
  const bridge = getBridge();
  if (!bridge) {
    return {
      context: {},
      locale: 'zh-CN',
      theme: readHostAppearance(),
    };
  }
  await bridge.ready;
  return {
    context: bridge.context || {},
    locale: bridge.locale || 'zh-CN',
    theme: readHostAppearance(bridge.theme),
  };
}

export async function invokeRPC<T = unknown>(
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs = 30000,
): Promise<T> {
  const bridge = getBridge();
  if (!bridge) {
    throw new Error('DBX Host bridge (window.dbxPlugin) is not available.');
  }
  return bridge.invoke<T>(method, params, { timeoutMs });
}

export async function storageGet<T = string>(key: string): Promise<T | null> {
  try {
    const bridge = getBridge();
    if (bridge?.capabilities?.storage && bridge.storage) {
      const value = await bridge.storage.get(key);
      return (value as T) ?? null;
    }
    const raw = window.localStorage.getItem(`zt:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function storageSet(key: string, value: unknown): Promise<void> {
  try {
    const bridge = getBridge();
    if (bridge?.capabilities?.storage && bridge.storage) {
      await bridge.storage.set(key, value);
      return;
    }
    window.localStorage.setItem(`zt:${key}`, JSON.stringify(value));
  } catch {
    // Ignore persistence failures gracefully inside sandbox.
  }
}

export async function copyText(text: string): Promise<boolean> {
  const bridge = getBridge();
  try {
    if (bridge?.clipboard?.writeText) {
      await bridge.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to browser clipboard APIs.
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback for restricted iframes/WebView2.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function openExternalUrl(url: string): Promise<'opened' | 'copied' | 'failed'> {
  let safeUrl = '';
  try {
    const cleaned = url.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();
    if (!cleaned || cleaned.startsWith('//')) return 'failed';
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'failed';
    }
    safeUrl = parsed.href;
  } catch {
    return 'failed';
  }

  const bridge = getBridge();
  if (bridge?.capabilities?.openUrl && bridge.openUrl) {
    try {
      const res = await bridge.openUrl(safeUrl);
      if (res?.opened) return 'opened';
      // Fall through to clipboard copy when host restricts openUrl allowlist.
    } catch {
      // Fall through to clipboard copy.
    }
  }
  const copied = await copyText(safeUrl);
  return copied ? 'copied' : 'failed';
}
