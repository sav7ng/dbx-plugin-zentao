---
name: zentao-scope-guard
description: Check dbx-plugin-zentao OpenSpec implementation scope before or during apply work.
---

# ZenTao Scope Guard

## Workflow

1. Read `openspec/config.yaml`, the active change's `.openspec.yaml`, `00`–`08` artifacts, and `git status --short`.
2. Map each modified file to a task in `08-tasks.md` and at least one `R-xx` / `AC-xx`.
3. Flag scope drift:
   - features not backed by specs or tasks;
   - hardcoded internal IPs, credentials, or tokens;
   - modifications to global `openspec-*` skills or CLI;
   - build outputs or `.dbx-dev/` accidentally tracked in Git.

## Output

Return `PASS`, `CONCERNS`, or `FAIL` with reviewed files, gaps, and required artifact updates.
