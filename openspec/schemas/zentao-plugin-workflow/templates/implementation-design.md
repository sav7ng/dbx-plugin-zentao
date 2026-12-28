# 实现设计

> 至少必须做：说明 `manifest.json`、Go Sidecar 分层、禅道双通道映射、MCP Bridge 与 React Workbench 边界。  
> 禁止做：不得在前端直连禅道或绕过 Sidecar 接触凭据。  
> 验收口径：实现路径足够支撑 `08-tasks.md` 精确拆分。

## 1. 设计依据

## 2. 变更类型

- 新功能 / 现有能力演进 / 重构 / 修复 / 上架合规

## 3. 模块与文件边界

| 区域 | 文件 / 包 | 变更类型 | 关联需求 |
|------|-----------|----------|----------|
| Manifest / Config |  | 新增 / 修改 / 不变 | R- |
| `backend/internal/zentao` |  |  |  |
| `backend/internal/service` |  |  |  |
| `backend/internal/mcp` |  |  |  |
| `backend/internal/plugin` |  |  |  |
| `ui-src/src/` |  |  |  |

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

## 6. 错误处理与 Flex 类型解码

## 7. 兼容性与回滚

## 8. 需求覆盖

| R 编号 | 实现设计覆盖 |
|--------|--------------|
| R-01 |  |

## 9. 自检清单

- [ ] Sidecar / UI / MCP 职责清晰
- [ ] 401/会话过期自动重登与并发锁已说明
- [ ] 双层 JSON 解包与 Flex 类型解码已覆盖
- [ ] REST-only 优雅降级策略已说明
