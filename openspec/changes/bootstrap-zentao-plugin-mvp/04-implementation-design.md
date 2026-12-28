# 实现设计

## 1. 设计依据

依据 `01-requirements-summary.md` 与 `03-product-interaction-design.md` 落地插件分层架构。

## 2. 变更类型

- 新功能（从零构建插件仓库 MVP）

## 3. 模块与文件边界

| 区域 | 文件 / 包 | 变更类型 | 关联需求 |
|------|-----------|----------|----------|
| Manifest / Config | `manifest.json`, `dbx-plugin.toml`, `.dbx-store.json`, `assets/*.svg` | 新增 | R-02, R-04, R-06 |
| `backend/internal/zentao` | `config.go`, `auth.go`, `client.go`, `models.go`, `errors.go` | 新增 | R-02, R-03 |
| `backend/internal/service` | `service.go` 及各业务领域文件 | 新增 | R-03 |
| `backend/internal/mcp` | `tools.go`, `handler.go` | 新增 | R-04 |
| `backend/internal/plugin` | `handler.go`, `detect.go`, `session.go` | 新增 | R-02, R-03, R-04 |
| `ui-src/src/` | `bridge/`, `theme/`, `i18n/`, `context/`, `components/`, `pages/` | 新增 | R-05 |

## 4. 架构与数据流

```mermaid
flowchart LR
    UI["React Workbench (iframe)"] --> Bridge["window.dbxPlugin"]
    Bridge --> Sidecar["Go Sidecar (plugin)"]
    Sidecar --> Service["service"]
    Service --> Dual["zentao Dual-API (REST v1 + Page JSON)"]
    MCP["DBX MCP Gateway"] --> Sidecar
```

## 5. 双通道认证、并发与降级策略

- **REST v1**：`POST /api.php/v1/tokens` 换取 Token（或复用手动 `api_token`），`Token` Header 认证，遇 `401` 在互斥锁内自动刷新并重试一次。
- **Built-in JSON**：复用手动 `session_cookie` 或走 `m=api&f=getSessionID&t=json` → `m=user&f=login&t=json`（`md5(md5(password)+rand)` 优先，失败兼容明文），遇登录跳转或未授权自动重登一次。
- **优雅降级**：若 REST v1 成功而 Built-in JSON 失败，标记 `pageApiAvailable: false` 保留连接可用，并在状态接口明确返回诊断说明。
- **MCP 会话复用**：`mcp/call` 按 `connection.id` + 端点/凭据 SHA-256 指纹缓存会话（TTL 10 分钟），防止重复登录并隔离不同配置。

## 6. 错误处理与 Flex 类型解码

- 定义 `FlexInt`、`FlexFloat`、`FlexString`、`FlexUser` 兼容禅道 20.4 数字/字符串混用、空数组替代对象及多态用户对象。
- 对 `PUT/DELETE /product/:id` 等 20.4 单复数路径差异封装 `404` 自动回退。

## 7. 兼容性与回滚

- 兼容禅道 16.5–20.x 同代 REST v1 与内置页面 JSON 接口。
- 独立新建仓库，回滚直接 revert 对应 Git 提交。

## 8. 需求覆盖

| R 编号 | 实现设计覆盖 |
|--------|--------------|
| R-02 | `internal/zentao` + `internal/plugin` |
| R-03 | `internal/service` + `ui-src/src/pages/*` |
| R-04 | `internal/mcp` + `manifest.json` |
| R-05 | `ui-src/src/*` |
| R-06 | `manifest.json`, `dbx-plugin.toml`, `.dbx-store.json`, `.github/workflows/*` |

## 9. 自检清单

- [x] Sidecar / UI / MCP 职责清晰
- [x] 401/会话过期自动重登与并发锁已说明
- [x] 双层 JSON 解包与 Flex 类型解码已覆盖
- [x] REST-only 优雅降级策略已说明
