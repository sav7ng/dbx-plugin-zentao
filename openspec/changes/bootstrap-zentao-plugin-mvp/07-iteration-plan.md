# 迭代计划

## 1. 元信息

| 字段 | 内容 |
|------|------|
| Change ID | `bootstrap-zentao-plugin-mvp` |
| Review Mode | full |
| Sprint 数 | 1（分 4 个连续执行阶段完成 MVP） |

## 2. Sprint 总览

| Sprint | 目标 | 范围 | PLS 聚合 | 状态 |
|--------|------|------|----------|------|
| Sprint 1 | 完成可运行、可测试、可打包的完整 `0.1.0` MVP | 工作流 + Manifest + Go Sidecar + 34 MCP 工具 + 6 大 React 视图 + CI/CD 与打包验证 | 27 (C4) | 当前 Sprint |

## 3. 依赖关系

```mermaid
flowchart LR
    S0["Stage 0: OpenSpec 工作流"] --> S1["Stage 1: Manifest & Go Sidecar"]
    S1 --> S2["Stage 2: MCP Bridge & 单测"]
    S2 --> S3["Stage 3: React/AntD UI"]
    S3 --> S4["Stage 4: CI/CD & .dbxp 打包验证"]
```

## 4. 风险与缓解

- 依赖拉取风险：若 `dbx-plugin-sdk` Go 子模块代理不可达，则在 `backend/internal/dbxsdk/` 内置官方单文件 SDK 协议实现。
- Manifest 校验风险：使用 JSON Schema Draft 2020-12 自动化校验。

## 5. 验收入口

详见 `08-tasks.md` 第 5 节验证任务。

## 6. 自检清单

- [x] 当前 Sprint 已明确
- [x] 已合理拆分为 4 个连续阶段
- [x] 验收入口可执行
