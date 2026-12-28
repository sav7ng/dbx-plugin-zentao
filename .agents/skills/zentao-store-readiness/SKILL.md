---
name: zentao-store-readiness
description: Check DBX Store submission readiness for manifest, .dbx-store.json, icons, license, CI/CD, and .dbxp package contents.
---

# ZenTao Store Readiness

## Workflow

1. Check `manifest.json` conforms strictly to `manifest.schema.json` with valid semver, source/homepage URLs, icon paths, and `zh-CN` localization.
2. Check `.dbx-store.json`, `LICENSE`, `README.md`, and `.github/workflows/plugin-release.yml`.
3. Verify `.dbxp` build contains only intended runtime files (`manifest.json`, `assets/`, `ui/`, `bin/`, `LICENSE`) and excludes `.dbx-dev/`, `ui-src/node_modules/`, and secrets.
4. Confirm verification report (`09-verification-report.md`) documents real test/build evidence and remaining manual desktop/store checks.

## Output

Return `Ready`, `Ready with follow-ups`, or `Not ready` with blockers and owner categories.
