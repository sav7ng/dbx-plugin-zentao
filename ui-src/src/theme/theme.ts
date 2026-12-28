import { theme as antdTheme } from 'antd';
import type { ThemeConfig } from 'antd';

export const SPACE = {
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
} as const;

export const LIGHT_COLORS = {
  primary: '#1677ff',
  success: '#389e0d',
  warning: '#d48806',
  error: '#cf1322',
  bgLayout: '#f8fafc',
  bgContainer: '#ffffff',
  bgSubtle: '#f8fafc',
  bgMuted: '#f1f5f9',
  text: '#0f172a',
  textSecondary: '#475569',
  textTertiary: '#64748b',
  textQuaternary: '#94a3b8',
  border: '#cbd5e1',
  borderSecondary: '#e2e8f0',
} as const;

export const DARK_COLORS = {
  primary: '#3b82f6',
  success: '#49aa19',
  warning: '#d89614',
  error: '#dc4446',
  bgLayout: '#0f172a',
  bgContainer: '#1e293b',
  bgSubtle: '#172033',
  bgMuted: '#263245',
  text: '#f1f5f9',
  textSecondary: '#cbd5e1',
  textTertiary: '#94a3b8',
  textQuaternary: '#64748b',
  border: '#334155',
  borderSecondary: '#273449',
} as const;

export function buildAdminTheme(isDark: boolean, _tokens?: Record<string, string>): ThemeConfig {
  const palette = isDark ? DARK_COLORS : LIGHT_COLORS;
  const primary = palette.primary;

  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: primary,
      colorInfo: primary,
      colorSuccess: palette.success,
      colorWarning: palette.warning,
      colorError: palette.error,
      colorBgLayout: palette.bgLayout,
      colorBgContainer: palette.bgContainer,
      colorFillAlter: palette.bgSubtle,
      colorText: palette.text,
      colorTextSecondary: palette.textSecondary,
      colorTextTertiary: palette.textTertiary,
      colorTextQuaternary: palette.textQuaternary,
      colorBorder: palette.border,
      colorBorderSecondary: palette.borderSecondary,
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
        headerBg: palette.bgSubtle,
        headerColor: palette.textSecondary,
        rowHoverBg: palette.bgSubtle,
        rowSelectedBg: isDark ? 'rgba(59, 130, 246, 0.16)' : '#eff6ff',
        rowSelectedHoverBg: isDark ? 'rgba(59, 130, 246, 0.24)' : '#dbeafe',
        borderColor: palette.borderSecondary,
        borderRadiusLG: 12,
        cellPaddingBlock: 10,
        cellPaddingInline: 12,
        cellFontSize: 13,
        cellFontSizeSM: 12,
      },
      Form: {
        labelFontSize: 12,
        labelColor: isDark ? '#cbd5e1' : '#334155',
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
        fontWeight: 400,
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        paddingInline: 14,
      },
      Input: { borderRadius: 8, borderRadiusSM: 6 },
      InputNumber: { borderRadius: 8, borderRadiusSM: 6 },
      Select: { borderRadius: 8, borderRadiusSM: 6 },
      DatePicker: { borderRadius: 8, borderRadiusSM: 6 },
      Tag: {
        borderRadiusSM: 6,
        defaultBg: palette.bgMuted,
        defaultColor: palette.textSecondary,
        fontSizeSM: 12,
      },
      Menu: {
        itemBorderRadius: 8,
        itemMarginInline: 8,
        itemHeight: 36,
        fontSize: 13,
        groupTitleFontSize: 11,
        activeBarBorderWidth: 0,
        itemSelectedBg: isDark ? 'rgba(59, 130, 246, 0.16)' : 'rgba(22, 119, 255, 0.08)',
        itemSelectedColor: primary,
      },
      Drawer: { paddingLG: 20 },
      Modal: { borderRadiusLG: 12, titleFontSize: 15 },
      Descriptions: { titleMarginBottom: 12, labelBg: palette.bgSubtle },
      Segmented: {
        borderRadius: 8,
        borderRadiusSM: 6,
        itemSelectedBg: palette.bgContainer,
        itemSelectedColor: palette.text,
        trackBg: palette.bgMuted,
      },
    },
  };
}
