---
name: zentao-mcp-security-review
description: Audit DBX MCP tool definitions, manifest parity, annotations, credential isolation, and secret redaction.
---

# ZenTao MCP Security Review

## Workflow

1. Read `.agents/rules/zentao-mcp-security.mdc`, `manifest.json`, and `backend/internal/mcp/`.
2. Verify 1-to-1 parity between `manifest.json` `contributions[mcp].tools` and `mcp/tools`.
3. Verify `readOnlyHint: true` is present ONLY on `read` tools and `destructiveHint: true` on `full` delete tools.
4. Confirm no tool schema accepts `connectionId` or credentials and all property names match `^[a-zA-Z0-9_]+$`.
5. Confirm `mcp/tools` performs no network I/O and `mcp/call` handles missing/invalid lifecycle safely with redacted errors.

## Output

Return `PASS`, `CONCERNS`, or `FAIL` with exact tool/file findings.
