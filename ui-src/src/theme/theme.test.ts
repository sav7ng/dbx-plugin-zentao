import { describe, expect, it } from 'vitest';
import { buildAdminTheme, DARK_COLORS, inferAppearanceFromTokens, LIGHT_COLORS } from './theme';

describe('theme token polarity guards', () => {
  it('rejects light host tokens when building dark theme', () => {
    const cfg = buildAdminTheme(true, {
      '--color-background': '#ffffff',
      '--color-card': '#ffffff',
      '--color-border': '#e4e4e7',
      '--color-primary': '#18181b',
    });

    expect(cfg.token?.colorBgLayout).toBe(DARK_COLORS.bgLayout);
    expect(cfg.token?.colorBgContainer).toBe(DARK_COLORS.bgContainer);
    expect(cfg.token?.colorBorderSecondary).toBe(DARK_COLORS.borderSecondary);
    expect(cfg.token?.colorPrimary).toBe(DARK_COLORS.primary);
  });

  it('accepts matching dark host tokens in dark theme', () => {
    const cfg = buildAdminTheme(true, {
      '--color-background': '#111114',
      '--color-card': '#18181c',
      '--color-border': '#2c2c34',
      '--color-primary': '#3b82f6',
    });

    expect(cfg.token?.colorBgLayout).toBe('#111114');
    expect(cfg.token?.colorBgContainer).toBe('#18181c');
    expect(cfg.token?.colorBorderSecondary).toBe('#2c2c34');
    expect(cfg.token?.colorPrimary).toBe('#3b82f6');
  });

  it('keeps light palette surfaces even when dark host tokens are supplied', () => {
    const cfg = buildAdminTheme(false, {
      '--color-background': '#141315',
      '--color-card': '#1a1a1d',
      '--color-border': '#27272b',
    });

    expect(cfg.token?.colorBgLayout).toBe(LIGHT_COLORS.bgLayout);
    expect(cfg.token?.colorBgContainer).toBe(LIGHT_COLORS.bgContainer);
    expect(cfg.token?.colorBorderSecondary).toBe(LIGHT_COLORS.borderSecondary);
  });

  it('infers appearance from rgb/hex tokens and ignores unsupported formats', () => {
    expect(inferAppearanceFromTokens({ '--color-background': '#ffffff' })).toBe('light');
    expect(inferAppearanceFromTokens({ '--color-card': 'rgb(255, 255, 255)' })).toBe('light');
    expect(inferAppearanceFromTokens({ '--color-background': '#141315' })).toBe('dark');
    expect(inferAppearanceFromTokens({ '--color-card': 'rgb(20, 19, 21)' })).toBe('dark');
    expect(inferAppearanceFromTokens({ '--color-background': 'oklch(0.2 0 0)' })).toBeNull();
    expect(inferAppearanceFromTokens(undefined)).toBeNull();
  });
});
