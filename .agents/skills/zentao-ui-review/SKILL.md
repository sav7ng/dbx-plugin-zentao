---
name: zentao-ui-review
description: Review React 18 + Ant Design 5 workbench UI changes for abcy style fidelity and DBX sandbox compliance.
---

# ZenTao UI Review

## Workflow

1. Read `.agents/rules/zentao-react-antd-quality.mdc` and modified files under `ui-src/`.
2. Check sandbox compliance: `MemoryRouter`, `base: "./"`, no external CDN, no native `alert`/`confirm`/`prompt`, `SafeHtml` for ZenTao HTML fields.
3. Check `abcy` visual parity in light mode and DBX token compatibility in dark mode (`dbx-plugin-env` listener).
4. Check `zh-CN` / `en` localization completeness and read-only/write-mode safety switch gating.
5. Check loading, empty, error, and disabled states across all tables, drawers, and modals.

## Output

Report issues ordered by severity with file/line references and recommended fixes.
