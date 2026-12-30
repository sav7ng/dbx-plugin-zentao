import { theme as antdTheme } from 'antd';
import type { ThemeConfig } from 'antd';

export const SPACE = {
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
} as const;

export const LIGHT_COLORS = {
  primary: '#2563eb',
  primaryBtn: '#18181b',
  primaryBtnHover: '#2e2e32',
  primaryBtnActive: '#09090b',
  primaryBtnText: '#ffffff',
  link: '#2563eb',
  success: '#10b981',
  warning: '#f59e0b',
  error: '#ef4444',
  bgLayout: '#ffffff',
  bgSidebar: '#fafafa',
  bgContainer: '#ffffff',
  bgSubtle: '#fafafa',
  bgMuted: '#f4f4f5',
  text: '#18181b',
  textSecondary: '#52525b',
  textTertiary: '#71717a',
  textQuaternary: '#a1a1aa',
  border: '#d4d4d8',
  borderSecondary: '#e4e4e7',
} as const;

export const DARK_COLORS = {
  primary: '#5b8ff9',
  primaryBtn: '#e8e8ec',
  primaryBtnText: '#141315',
  link: '#7aa7f8',
  success: '#22c55e',
  warning: '#f59e0b',
  error: '#ef4444',
  bgLayout: '#141315',
  bgSidebar: '#18181b',
  bgContainer: '#1a1a1d',
  bgSubtle: '#202024',
  bgMuted: '#2a292e',
  bgElevated: '#1e1e22',
  bgInput: '#242428',
  text: '#ececef',
  textSecondary: '#a1a1aa',
  textTertiary: '#71717a',
  textQuaternary: '#52525b',
  border: '#35353b',
  borderSecondary: '#27272b',
} as const;

function safeColorToken(raw: string | undefined, fallback: string): string {
  const v = (raw || '').trim();
  if (/^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d)/.test(v)) return v;
  return fallback;
}

export function parseColorLuminance(raw?: string): number | null {
  const v = (raw || '').trim();
  if (!v) return null;

  let r: number;
  let g: number;
  let b: number;

  const hexMatch = /^#([0-9a-fA-F]{3,8})$/.exec(v);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3 || hex.length === 4) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else if (hex.length === 6 || hex.length === 8) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    } else {
      return null;
    }
  } else {
    const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(v);
    if (!rgbMatch) return null;
    r = Math.min(255, parseInt(rgbMatch[1], 10));
    g = Math.min(255, parseInt(rgbMatch[2], 10));
    b = Math.min(255, parseInt(rgbMatch[3], 10));
  }

  // Relative perceptual luminance (0 = black, 1 = white).
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function inferAppearanceFromTokens(tokens?: Record<string, string>): 'light' | 'dark' | null {
  if (!tokens) return null;
  const lum = parseColorLuminance(tokens['--color-background']) ?? parseColorLuminance(tokens['--color-card']);
  if (lum === null) return null;
  if (lum < 0.4) return 'dark';
  if (lum > 0.6) return 'light';
  return null;
}

function safeSurfaceToken(raw: string | undefined, fallback: string, expectDark: boolean): string {
  const candidate = safeColorToken(raw, '');
  if (!candidate) return fallback;
  const lum = parseColorLuminance(candidate);
  if (lum === null) return fallback;
  if (expectDark ? lum < 0.28 : lum > 0.72) {
    return candidate;
  }
  return fallback;
}

function safeBorderToken(raw: string | undefined, fallback: string, expectDark: boolean): string {
  const candidate = safeColorToken(raw, '');
  if (!candidate) return fallback;
  const lum = parseColorLuminance(candidate);
  if (lum === null) return fallback;
  if (expectDark ? lum < 0.35 : lum > 0.65) {
    return candidate;
  }
  return fallback;
}

function safePrimaryToken(raw: string | undefined, fallback: string, expectDark: boolean): string {
  const candidate = safeColorToken(raw, '');
  if (!candidate) return fallback;
  const lum = parseColorLuminance(candidate);
  if (lum === null) return fallback;
  if (expectDark && lum < 0.2) return fallback;
  if (!expectDark && lum > 0.85) return fallback;
  return candidate;
}

export function buildAdminTheme(isDark: boolean, tokens?: Record<string, string>): ThemeConfig {
  const palette = isDark ? DARK_COLORS : LIGHT_COLORS;
  const primary = safePrimaryToken(tokens?.['--color-primary'], palette.primary, isDark);
  const bgLayout = isDark ? safeSurfaceToken(tokens?.['--color-background'], palette.bgLayout, true) : palette.bgLayout;
  const bgContainer = isDark ? safeSurfaceToken(tokens?.['--color-card'], palette.bgContainer, true) : palette.bgContainer;
  const borderSecondary = isDark ? safeBorderToken(tokens?.['--color-border'], palette.borderSecondary, true) : palette.borderSecondary;

  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: primary,
      colorInfo: primary,
      colorLink: isDark ? DARK_COLORS.link : LIGHT_COLORS.link,
      colorLinkHover: isDark ? '#9ec0ff' : '#1d4ed8',
      colorLinkActive: isDark ? '#5b8ff9' : '#1e40af',
      colorSuccess: palette.success,
      colorWarning: palette.warning,
      colorError: palette.error,
      colorSuccessBg: isDark ? 'rgba(16, 185, 129, 0.18)' : '#ecfdf5',
      colorSuccessBorder: isDark ? 'rgba(52, 211, 153, 0.45)' : '#6ee7b7',
      colorSuccessText: isDark ? '#34d399' : '#059669',
      colorInfoBg: isDark ? 'rgba(59, 130, 246, 0.18)' : '#eff6ff',
      colorInfoBorder: isDark ? 'rgba(96, 165, 250, 0.45)' : '#93c5fd',
      colorInfoText: isDark ? '#60a5fa' : '#1d4ed8',
      colorWarningBg: isDark ? 'rgba(245, 158, 11, 0.18)' : '#fffbeb',
      colorWarningBorder: isDark ? 'rgba(251, 191, 36, 0.45)' : '#fcd34d',
      colorWarningText: isDark ? '#fbbf24' : '#d97706',
      colorErrorBg: isDark ? 'rgba(239, 68, 68, 0.18)' : '#fef2f2',
      colorErrorBorder: isDark ? 'rgba(248, 113, 113, 0.45)' : '#fca5a5',
      colorErrorText: isDark ? '#f87171' : '#dc2626',
      colorBgLayout: bgLayout,
      colorBgContainer: bgContainer,
      colorBgElevated: isDark ? DARK_COLORS.bgElevated : '#ffffff',
      colorFillAlter: palette.bgSubtle,
      colorText: palette.text,
      colorTextSecondary: palette.textSecondary,
      colorTextTertiary: palette.textTertiary,
      colorTextQuaternary: palette.textQuaternary,
      colorBorder: palette.border,
      colorBorderSecondary: borderSecondary,
      fontSize: 13,
      fontSizeSM: 12,
      fontSizeLG: 15,
      fontSizeHeading1: 22,
      fontSizeHeading4: 15,
      fontWeightStrong: 600,
      borderRadius: 8,
      borderRadiusLG: 12,
      borderRadiusSM: 6,
      controlHeight: 32,
      controlHeightSM: 26,
      fontFamily:
        "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
    },
    components: {
      Card: {
        borderRadiusLG: 12,
        headerFontSize: 15,
        headerFontSizeSM: 13,
        paddingLG: 20,
        padding: 16,
        headerHeight: 46,
        headerHeightSM: 40,
      },
      Table: {
        headerBg: isDark ? '#1b1b1e' : LIGHT_COLORS.bgSubtle,
        headerColor: isDark ? palette.textSecondary : LIGHT_COLORS.textTertiary,
        rowHoverBg: isDark ? '#222226' : '#f8f8f9',
        rowSelectedBg: isDark ? '#27272c' : '#f4f4f5',
        rowSelectedHoverBg: isDark ? '#2e2e34' : '#ededef',
        borderColor: isDark ? '#252529' : '#ececee',
        borderRadiusLG: 12,
        cellPaddingBlock: 10,
        cellPaddingInline: 12,
        cellFontSize: 13,
        cellFontSizeSM: 12,
      },
      Form: {
        labelFontSize: 12,
        labelColor: isDark ? '#a1a1aa' : '#52525b',
        verticalLabelPadding: '0 0 6px',
        itemMarginBottom: 14,
      },
      Statistic: {
        titleFontSize: 12,
        contentFontSize: 22,
      },
      Button: {
        borderRadius: 8,
        borderRadiusSM: 6,
        fontWeight: 500,
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        paddingInline: 14,
        ...(isDark
          ? {
              colorPrimary: DARK_COLORS.primaryBtn,
              colorPrimaryHover: '#ffffff',
              colorPrimaryActive: '#d4d4d8',
              primaryColor: DARK_COLORS.primaryBtnText,
              defaultBg: '#202024',
              defaultBorderColor: '#323238',
              defaultColor: '#e4e4e7',
              defaultHoverBg: '#2a292e',
              defaultHoverBorderColor: '#45454d',
              defaultHoverColor: '#ffffff',
            }
          : {
              colorPrimary: LIGHT_COLORS.primaryBtn,
              colorPrimaryHover: LIGHT_COLORS.primaryBtnHover,
              colorPrimaryActive: LIGHT_COLORS.primaryBtnActive,
              primaryColor: LIGHT_COLORS.primaryBtnText,
              defaultBg: '#ffffff',
              defaultBorderColor: '#e4e4e7',
              defaultColor: '#18181b',
              defaultHoverBg: '#f4f4f5',
              defaultHoverBorderColor: '#d4d4d8',
              defaultHoverColor: '#09090b',
            }),
      },
      Input: {
        borderRadius: 8,
        borderRadiusSM: 6,
        ...(isDark
          ? { colorBgContainer: DARK_COLORS.bgInput, colorBorder: DARK_COLORS.border }
          : { colorBgContainer: '#ffffff', colorBorder: '#e4e4e7' }),
      },
      InputNumber: {
        borderRadius: 8,
        borderRadiusSM: 6,
        ...(isDark
          ? { colorBgContainer: DARK_COLORS.bgInput, colorBorder: DARK_COLORS.border }
          : { colorBgContainer: '#ffffff', colorBorder: '#e4e4e7' }),
      },
      Select: {
        borderRadius: 8,
        borderRadiusSM: 6,
        ...(isDark
          ? { colorBgContainer: DARK_COLORS.bgInput, colorBorder: DARK_COLORS.border }
          : { colorBgContainer: '#ffffff', colorBorder: '#e4e4e7' }),
      },
      DatePicker: {
        borderRadius: 8,
        borderRadiusSM: 6,
        ...(isDark
          ? { colorBgContainer: DARK_COLORS.bgInput, colorBorder: DARK_COLORS.border }
          : { colorBgContainer: '#ffffff', colorBorder: '#e4e4e7' }),
      },
      Tag: {
        borderRadiusSM: 6,
        defaultBg: isDark ? '#242428' : '#f4f4f5',
        defaultColor: isDark ? '#c4c4cc' : '#52525b',
        fontSizeSM: 12,
      },
      Layout: {
        siderBg: isDark ? DARK_COLORS.bgSidebar : LIGHT_COLORS.bgSidebar,
        headerBg: isDark ? DARK_COLORS.bgSidebar : LIGHT_COLORS.bgContainer,
        bodyBg: bgLayout,
        triggerBg: isDark ? '#1c1c20' : LIGHT_COLORS.bgSidebar,
        triggerColor: isDark ? '#a1a1aa' : LIGHT_COLORS.textTertiary,
      },
      Menu: {
        itemBorderRadius: 8,
        itemMarginInline: 8,
        itemHeight: 36,
        fontSize: 13,
        groupTitleFontSize: 11,
        activeBarBorderWidth: 0,
        itemBg: 'transparent',
        subMenuItemBg: 'transparent',
        itemColor: '#52525b',
        itemHoverBg: '#f4f4f5',
        itemHoverColor: '#18181b',
        itemSelectedBg: isDark ? '#2a292e' : '#f0f0f2',
        itemSelectedColor: isDark ? '#f4f4f5' : '#18181b',
        groupTitleColor: '#a1a1aa',
        darkItemBg: 'transparent',
        darkSubMenuItemBg: 'transparent',
        darkItemHoverBg: '#232327',
        darkItemHoverColor: '#f4f4f5',
        darkItemSelectedBg: '#2a292e',
        darkItemSelectedColor: '#f4f4f5',
        darkItemColor: '#a1a1aa',
        darkGroupTitleColor: '#71717a',
      },
      Drawer: {
        paddingLG: 20,
        ...(isDark ? { colorBgElevated: DARK_COLORS.bgElevated } : {}),
      },
      Modal: {
        borderRadiusLG: 12,
        titleFontSize: 15,
        ...(isDark ? { contentBg: DARK_COLORS.bgElevated, headerBg: DARK_COLORS.bgElevated } : {}),
      },
      Descriptions: { titleMarginBottom: 12, labelBg: palette.bgSubtle },
      Segmented: {
        borderRadius: 8,
        borderRadiusSM: 6,
        itemSelectedBg: isDark ? '#323136' : '#ffffff',
        itemSelectedColor: isDark ? '#f4f4f5' : '#18181b',
        itemColor: isDark ? '#a1a1aa' : '#71717a',
        trackBg: isDark ? '#1d1d20' : '#f4f4f5',
      },
    },
  };
}
