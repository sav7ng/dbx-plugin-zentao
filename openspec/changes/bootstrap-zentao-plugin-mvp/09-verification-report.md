# 验证报告

## 1. 元信息

- Change ID：`bootstrap-zentao-plugin-mvp`
- 验证日期：2026-12-28
- 目标插件：`io.github.sav7ng.zentao@0.1.0`

## 2. 验收结论

- 结论：自动验证全部通过；桌面端实机禅道联调与 DBX Store 提交待用户侧完成
- 归档建议：Ready for archive（待实机验收后归档）

## 3. 计划 vs 实际

| 任务 | 计划 | 实际 | 证据 |
|------|------|------|------|
| 3.1 | OpenSpec 自定义工作流与 `.agents/` | 已完成 | 4 基线 spec 通过 `--strict` |
| 3.2 | Manifest / Store / 图标 | 已完成 | AJV Draft 2020-12 校验 `valid` |
| 3.3 | Go Sidecar 双通道 | 已完成 | `go test -race ./...` 全绿 |
| 3.4 | MCP 34 工具与一致性单测 | 已完成 | `TestManifestMCPParityAndSchema` PASS |
| 3.5 | React 18 + Ant Design 5 UI | 已完成 | `tsc --noEmit` + `vite build` + `DBX_UI_BUILD_SUCCESS` |
| 3.6 | CI/CD 与 README | 已完成 | 已创建 `ci.yml`、`plugin-release.yml`、`README.md` |

## 4. 变更范围

| 类型 | 文件 / 范围 | 说明 |
|------|-------------|------|
| OpenSpec | `openspec/`, `.agents/` | `zentao-plugin-workflow`（00–10 + 12 模板 + 5 rules + 4 skills + 4 基线 specs） |
| Backend (Go) | `backend/main.go`, `backend/internal/{dbxsdk,zentao,service,mcp,plugin}` | 双通道客户端、34 MCP 工具、单元测试 |
| Frontend (React) | `ui-src/` | `abcy` 风格 6 大控制面板页面、明暗主题、双语、`SafeHtml` |
| 配置 / CI | `manifest.json`, `dbx-plugin.toml`, `.dbx-store.json`, `LICENSE`, `README.md`, `.github/workflows/*` | 打包与 DBX Store 上架配置 |

## 5. 自动验证

| 命令 | 结果 | 关键证据 |
|------|------|----------|
| `openspec validate --specs --strict` | PASS | `Totals: 4 passed, 0 failed (4 items)` |
| `ajv validate --spec=draft2020 -s /tmp/dbx_manifest.schema.json -d manifest.json` | PASS | `manifest.json valid` |
| `cd backend && go test -v -race ./... && go vet ./...` | PASS | `mcp`, `plugin`, `zentao` 全通过 |
| `pnpm --dir ui-src run build` | PASS | 产出 `ui/index.html`（相对路径 `./assets/*`）与 `DBX_UI_BUILD_SUCCESS` |
| `npx --yes @dbx-app/plugin-cli package .` | PASS | `dist/io.github.sav7ng.zentao-0.1.0-darwin-arm64.dbxp`（5,525,389 字节，仅含 9 个纯净运行时文件，SHA-256 `c55c83c0debb893849d6b61d6f52bc901435d22ab209822bdec8c0d299872408`） |

## 6. 手工验证与待实机确认场景

| 场景 | 步骤 | 状态 |
|------|------|------|
| Dev-Host 本地调试 | 运行 `npx @dbx-app/plugin-cli dev --path . --port 5190`，测试表单与明暗/双语切换 | 待用户实机确认 |
| DBX 桌面端实机连禅道 20.4 | 开启未签名开发包 → 导入 `.dbxp` → 新建禅道连接并验证双通道状态 | 待用户实机确认 |
| 外部 AI MCP 调用 | 在 DBX 设置 → MCP → 能力放行工具组后，在 Claude Code / Cursor 调用 `dbx_zentao__my_dashboard` 等 | 待用户实机确认 |

## 7. 遗留问题与风险

- 禅道内置页面 JSON 接口在不同小版本或二开实例上可能存在表单字段差异，已在连接层提供 `session_cookie` 兜底与 REST-only 优雅降级。
- `dbx-plugin` 打包器要求 Go 主入口位于 `backend/main.go`（已将原 `backend/cmd/dbx-zentao/main.go` 迁至 `backend/main.go` 并验证通过）。

## 8. 自检清单

- [x] 未完成任务已如实标记
- [x] 构建/验证失败未写成通过
- [x] 归档建议与证据一致
