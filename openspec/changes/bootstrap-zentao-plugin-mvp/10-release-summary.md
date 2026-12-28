# 交付总结

## 1. 修订信息

- Change ID：`bootstrap-zentao-plugin-mvp`
- 版本：`0.1.0`
- 日期：2026-12-28

## 2. 已交付能力

1. **项目级 OpenSpec 自定义工作流**（`zentao-plugin-workflow`）：00–10 产物链、12 个标准化模板、5 个 `.agents/rules/`、4 个 `.agents/skills/`、4 个基线 specs。
2. **DBX 插件骨架与商店元数据**：`manifest.json`（严格符合 Draft 2020-12 Schema）、`dbx-plugin.toml`、`.dbx-store.json`、`assets/*.svg`、`LICENSE`、`README.md`。
3. **Go Sidecar 双通道客户端**：RESTful API v1（Token + 401 自动续期）+ 内置页面 JSON（`getSessionID` + 摘要/明文/Cookie 登录 + 双层 JSON 解包 + 过期重登）+ `detect-endpoint` + REST-only 优雅降级。
4. **DBX MCP 工具桥接**：6 个 Toolset、34 个工具（17 `read` / 13 `write` / 4 `full`），与 `manifest.json` 一一对应并通过一致性单元测试。
5. **React 18 + Ant Design 5 工作台 UI**：`abcy` 后台视觉风格、浅色/深色主题与 `zh-CN`/`en` 实时切换、默认只读保护开关、6 大功能视图（我的地盘/产品与需求/项目与执行/任务与工时/Bug 跟踪/连接与 MCP）。
6. **CI/CD 与 `.dbxp` 打包**：`.github/workflows/ci.yml`、`.github/workflows/plugin-release.yml`（5 平台矩阵）与本地验证通过的 `darwin-arm64` `.dbxp` 候选包。

## 3. OpenSpec 变化

- 新增基线能力：`connection-and-dual-api`、`mcp-tool-bridge`、`workbench-console`、`store-packaging`。

## 4. 代码与配置变化

- 新建完整仓库 `/Users/saving/Development/Code/dbx-plugin-zentao`。

## 5. 安全与协议影响

- 最小权限：`["host.workbench", "host.events", "host.storage", "host.ai"]`。
- 仓库内零硬编码内网 IP、账号、密码、Token 或 Cookie。
- 禅道富文本均经 `SafeHtml` 清洗渲染。

## 6. 验证结论

引用 `09-verification-report.md`：全部 5 项自动校验通过（OpenSpec `--strict`、Manifest Schema、Go `-race` 单测 & vet、UI 类型检查 & 构建、`.dbxp` 打包与内容核验）。

## 7. 已知限制

- 测试用例/测试单、反馈/工单管理规划在 Sprint 2。
- 实机禅道 20.4 与外部 AI 客户端 MCP 端到端联调需在用户本机 DBX 桌面端执行。

## 8. DBX Store 发布与实机验收事项

1. 在本地 DBX 开启「允许安装未签名开发包」，导入 `dist/io.github.sav7ng.zentao-0.1.0-darwin-arm64.dbxp` 完成实机连接、面板操作与 MCP 联调；
2. 推送代码到 GitHub `sav7ng/dbx-plugin-zentao` 并创建 `v0.1.0` Release，自动产出 5 平台 `.dbxp`、`artifact.json` 与 `release-candidates.json`；
3. Fork `t8y2/dbx-store` 提交 `publishers/sav7ng.json` 与 `candidates/io.github.sav7ng.zentao.json` PR，等待官方审核并 Ed25519 签名上架。

## 9. 归档建议

待本机 DBX 实机验收通过后，可执行 `openspec archive bootstrap-zentao-plugin-mvp`。

## 10. 自检清单

- [x] 已引用 09 验证结论
- [x] 未承诺未验证能力
- [x] DBX Store / 桌面端实机 MCP 事项已列明
- [x] 可随 change 一并归档
