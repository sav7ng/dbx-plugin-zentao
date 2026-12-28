# 需求复杂度评估

## 1. Change 元信息

| 字段 | 内容 |
|------|------|
| Change ID | `bootstrap-zentao-plugin-mvp` |
| 需求标题 | 初始化 `dbx-plugin-zentao` 完整 MVP（OpenSpec 工作流 + Go Sidecar 双通道 + MCP + React/AntD 工作台 + DBX Store 打包） |
| 起草日期 | 2026-12-28 |
| 评估人 | AI / sav7ng |

## 2. 需求概览

面向禅道开源版 20.4 构建可上架 DBX Store 的 DBX 原生插件，通过 Go Sidecar 双通道（RESTful API v1 + 内置页面 JSON 接口）补齐「我的地盘/待办」与主流程流转能力，向外部 AI 与 DBX 内置 AI 暴露 34 个 MCP 工具，并提供 `abcy` 后台风格的 React + Ant Design 5 控制面板。

## 3. 前置门禁结论

- 结论：允许继续生成 `01-requirements-summary.md`
- Review Mode：full
- 主要原因：从零建立跨前后端、MCP 协议、双通道外部集成与 DBX Store 发布管线的完整插件仓库，属于多面高协同需求。

## 4. 来源与裁决

- 需求来源：用户明确要求与确认（Plugin ID `io.github.sav7ng.zentao`、Publisher `sav7ng`、MIT、Go Sidecar + React/AntD `abcy` 风格、覆盖基础功能 + 我的地盘/待办、计划提交 DBX Store）。
- 接口事实来源：禅道开源版 20.4 实时接口文档与只读响应验证。

## 5. PLS 复杂度评估

| 维度 | 分值 | 依据 |
|------|------|------|
| Point | 4 | 新建完整插件骨架与 6 大功能视图 + 34 个 MCP 工具 |
| Line | 4 | 贯穿 OpenSpec、Manifest、Go Sidecar、MCP、React UI 与 CI/CD |
| Surface | 4 | 影响连接认证、双通道 API、MCP 权限边界、工作台 UI 与商店打包 |
| Risk | 3 | 禅道 20.4 双层 JSON 与柔性字段兼容、Secret Store 脱敏与沙箱 CSP 约束 |

- PLS Score = P + 2L + 3S + R：4 + 8 + 12 + 3 = 27
- 等级：C4
- 置信度：高

## 6. DBX 插件影响面检查

| 影响面 | 是否涉及 | 说明 |
|--------|----------|------|
| `manifest.json` / 权限 / 连接字段 | 是 | 新建 Manifest v1，声明最小权限、`connection-provider`、`workbench`、`mcp` |
| Go Sidecar / JSON-RPC 路由 | 是 | 新建 `backend/` Go 工程 |
| 禅道 20.4 双通道（REST v1 / Built-in JSON） | 是 | 必选双通道适配器并支持 REST-only 降级 |
| MCP 工具清单与 `read`/`write`/`full` 权限 | 是 | 6 Toolsets、34 工具，`external_tools: true` |
| React + Ant Design 5 工作台 UI | 是 | `ui-src/` 6 大视图与 `abcy` 主题 |
| 明暗主题 / `zh-CN` & `en` 国际化 | 是 | 实时响应 `dbx-plugin-env` |
| Secret Store / CSP / 沙箱 / XSS | 是 | 凭据隔离、`MemoryRouter`、`SafeHtml`、脱敏 |
| DBX Store 元数据 / 多平台 `.dbxp` 打包 | 是 | `.dbx-store.json`、`dbx-plugin.toml`、Release Workflow |

## 7. 拆分建议

按 4 个连续执行阶段推进：Stage 0 工作流 → Stage 1 Manifest & Go Sidecar → Stage 2 MCP Bridge & 单测 → Stage 3 React/AntD UI → Stage 4 CI/CD 与打包验证。

## 8. 自检清单

- [x] PLS 评分和 Review Mode 已给出
- [x] 阻断项已明确（无阻断）
- [x] DBX 插件专用影响面已逐项检查
- [x] 未硬编码内网 IP 或真实凭据
