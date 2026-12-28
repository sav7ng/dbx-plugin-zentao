# mcp-tool-bridge Specification

## Purpose
定义 `dbx-plugin-zentao` 向 DBX 内置 AI 助手与外部 `dbx` MCP 服务器暴露的 6 个 Toolset、34 个工具及权限安全边界。

## Requirements

### Requirement: 声明式 MCP 工具注册与 Manifest 一致性
系统 MUST 在 `manifest.json` 中声明 `ai_tools: true`、`external_tools: true`、6 个 `toolsets`（`my`、`products`、`projects`、`tasks`、`bugs`、`users`）及全部 34 个工具的 `access` 级别，并与 Sidecar `mcp/tools` 返回严格一一对应。

#### Scenario: 工具发现不触发网络副作用
- **WHEN** 宿主调用 `mcp/tools`
- **THEN** Sidecar MUST 仅返回工具定义、便携 JSON Schema 与注解，不发起任何禅道网络请求或资源变更

#### Scenario: 只读与高危注解严格对齐权限
- **WHEN** 工具在 `manifest.json` 中标记为 `read`
- **THEN** `mcp/tools` MUST 设置 `annotations.readOnlyHint: true`
- **WHEN** 工具标记为 `full`（删除类操作）
- **THEN** `mcp/tools` MUST 设置 `annotations.destructiveHint: true` 且不得设置 `readOnlyHint: true`

### Requirement: 凭据隔离与无状态生命周期调用
系统 MUST 在 `mcp/call` 中通过宿主传入的 `lifecycle` 解析连接凭据并按配置指纹复用会话，工具入参 Schema 不得包含 `connectionId` 或任何凭据字段。

#### Scenario: 缺失或非法连接上下文时安全失败
- **WHEN** `mcp/call` 收到缺少有效地址或凭据的 `lifecycle`
- **THEN** Sidecar MUST 返回 `isError: true` 的 MCP `CallToolResult` 且错误文本不得包含密码、Token 或 Cookie

### Requirement: 主流程与我的地盘工具覆盖
系统 MUST 通过 MCP 覆盖我的地盘与待办、产品与需求、项目与执行、任务与工时（含 `recordWorkhour`）、Bug 跟踪（含 `confirm`/解决/关闭/激活）以及用户与版本查询。

#### Scenario: 外部 AI 查询与流转任务
- **WHEN** 外部 AI 在 DBX 授权范围内调用 `dbx_zentao__list_tasks` 或 `dbx_zentao__record_task_workhour`
- **THEN** Sidecar MUST 正确路由至禅道双通道接口并返回结构化 JSON 文本结果
