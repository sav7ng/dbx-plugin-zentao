# 协议与安全影响评估

## 1. 影响结论

涉及最小权限、Secret Store 凭据托管、MCP 权限分级、沙箱 CSP、富文本 XSS 清洗与 TLS 可选配置；所有风险均已有明确缓解措施。

## 2. Manifest 最小权限

仅申请 `["host.workbench", "host.events", "host.storage", "host.ai"]`。由于 HTTP 请求全部在 Go Sidecar 发起，不申请 `host.network:*` 或任何敏感观测权限。

## 3. 凭据隔离与日志脱敏

- Secret Store 托管字段：`password`（`binding: "password"`）、`api_token`（`binding: "secret"`）、`session_cookie`（`binding: "secret"`）。
- `stdout` / `stderr` 纪律：`stdout` 仅输出 DBX JSON-RPC 2.0 协议帧；日志仅写 `stderr`。
- 错误信息脱敏策略：统一通过 `redactSecrets` 移除明文密码、Token、Cookie 及 `Set-Cookie`/`Token` 头值。

## 4. MCP 工具权限分级

| 权限级别 | 工具集合 | 注解（`readOnlyHint`/`destructiveHint`） | 风险说明 |
|----------|----------|-------------------------------------------|----------|
| `read` | 17 个查询工具（`my_profile`, `my_dashboard`, `my_assigned_items`, `list_todos`, `list_products`, `list_product_plans`, `list_stories`, `get_story`, `list_projects`, `list_executions`, `get_execution`, `list_tasks`, `get_task`, `list_bugs`, `get_bug`, `list_users`, `list_builds`） | `readOnlyHint: true` | 只读无副作用 |
| `write` | 13 个创建/编辑/流转/记工时工具 | 无 `readOnlyHint` | 会修改禅道业务数据，受 DBX 确认与权限策略约束 |
| `full` | 4 个删除工具（`delete_todo`, `delete_story`, `delete_task`, `delete_bug`） | `destructiveHint: true` | 高危不可逆删除，默认受 DBX 高危权限管控 |

## 5. 沙箱、CSP 与富文本 XSS 防护

- 前端 `base: "./"`、`MemoryRouter`、零外部 CDN、无原生弹窗。
- 禅道 HTML 描述与重现步骤通过 `SafeHtml` 移除 `<script>`、`<iframe>`、`<object>`、`on*` 属性及 `javascript:` URL。

## 6. TLS 与隧道传输安全

- HTTPS 默认校验证书；仅当用户显式开启 `skip_tls_verify` 时跳过（用于企业自签名证书）。
- 优先使用 DBX 传入的 `runtime.host`/`runtime.port` 走 SSH/SOCKS5 隧道。

## 7. 自检清单

- [x] 仅申请最小必需权限
- [x] 无真实凭据/内网 IP 硬编码
- [x] MCP 工具注解与 `manifest.json` `access` 严格一致
- [x] `SafeHtml` 清洗覆盖禅道富文本字段
