# 任务清单

## 1. 元信息

| 字段 | 内容 |
|------|------|
| Change ID | `bootstrap-zentao-plugin-mvp` |
| 当前 Sprint | Sprint 1 |
| 关联计划 | `07-iteration-plan.md` |

## 2. 当前 Sprint 目标

交付 `dbx-plugin-zentao` `0.1.0` 完整 MVP，并通过全部自动化校验与 `.dbxp` 本地打包。

## 3. 实施任务

- [x] 3.1 （R-01 / AC-01）初始化 Git、`.gitignore`、`LICENSE`、`openspec/` 自定义工作流、`.agents/rules/` 与 `.agents/skills/`。
- [x] 3.2 （R-02, R-04, R-06 / AC-06）创建 `manifest.json`、`dbx-plugin.toml`、`.dbx-store.json` 与 `assets/*.svg`。
- [x] 3.3 （R-02, R-03 / AC-02, AC-03）实现 `backend/` Go Sidecar（`zentao` 双通道客户端、`service` 聚合层、`plugin` RPC 路由与 `detect-endpoint`）。
- [x] 3.4 （R-04 / AC-04）实现 `backend/internal/mcp/` 34 个 MCP 工具与 `httptest`/Manifest 一致性单元测试。
- [x] 3.5 （R-05 / AC-05）搭建 `ui-src/`（React 18 + Ant Design 5 + `abcy` 主题 + DBX 桥接 + 双语 + 6 大核心页面与抽屉/弹窗）。
- [x] 3.6 （R-06 / AC-06）编写 `.github/workflows/ci.yml`、`.github/workflows/plugin-release.yml` 与 `README.md`。

## 4. 未来 Sprint 任务

- [ ] Sprint 2：测试用例/测试单管理、反馈/工单管理、看板视图（不在本次实现）。

## 5. 验证任务

- [x] 5.1 运行 `openspec validate --specs --strict` 与 `openspec status --change bootstrap-zentao-plugin-mvp`。
- [x] 5.2 校验 `manifest.json` 符合 DBX `manifest.schema.json`。
- [x] 5.3 运行 `cd backend && go test -v -race ./... && go vet ./...`。
- [x] 5.4 运行 `pnpm --dir ui-src run build` 并确认输出 `DBX_UI_BUILD_SUCCESS` 与相对路径资源。
- [x] 5.5 运行 `npx @dbx-app/plugin-cli package .` 并检查 `.dbxp` 包内容。
- [x] 5.6 产出 `09-verification-report.md`、`10-release-summary.md` 与交付说明。

## 6. Definition of Done

- [x] 当前 Sprint 任务全部完成
- [x] 验证任务有真实输出证据
- [x] specs 与实现一致
- [x] 无硬编码内网地址、凭据或敏感构建产物
