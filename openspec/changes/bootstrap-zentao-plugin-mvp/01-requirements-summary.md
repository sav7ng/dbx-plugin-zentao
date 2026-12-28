# 需求摘要

## 1. 文档元信息

| 字段 | 内容 |
|------|------|
| Change ID | `bootstrap-zentao-plugin-mvp` |
| 起草日期 | 2026-12-28 |
| 关联 00 | `00-requirement-complexity.md` |

## 2. 需求来源与优先级

- 用户明确需求与批准方案（P0）。
- DBX 官方插件与 MCP 规范（P0）。
- 禅道开源版 20.4 实测接口契约（P0）。

## 3. 探索记录摘要

| 编号 | 结论 | 来源 |
|------|------|------|
| EXP-01 | 禅道 20.4 RESTful v1 含 16 模块 82 接口，但缺失我的地盘/待办及任务/Bug/需求状态流转与工时登记 | 禅道 20.4 文档核验 |
| EXP-02 | 内置页面 JSON 接口统一返回 `{status, data, md5}` 双层 JSON 包裹，`data` 为 JSON 字符串 | 禅道 20.4 只读接口实测 |
| EXP-03 | 任务记工时准确函数名为 `recordWorkhour`，Bug 确认准确函数名为 `confirm` | 禅道 20.4 文档核验 |
| EXP-04 | DBX 外部 MCP 通过 `manifest.json` 的 `mcp.external_tools: true` + `tools` 声明暴露 `dbx_zentao__*` | DBX 文档与 Schema |

## 4. 需求条目

| 编号 | 需求 | 优先级 | 来源 | 验收点 |
|------|------|--------|------|--------|
| R-01 | 建立项目级 OpenSpec 自定义工作流（`zentao-plugin-workflow`）、规则与技能 | P0 | 用户要求 | AC-01 |
| R-02 | 禅道连接管理、自动探测路径与 REST v1 + 内置 JSON 双通道认证/自动续期 | P0 | 用户要求 / EXP-01 | AC-02 |
| R-03 | 完整覆盖我的地盘与待办、产品与需求、项目与执行、任务与工时、Bug 跟踪、用户与版本 | P0 | 用户要求 | AC-03 |
| R-04 | 向 DBX 内置 AI 与外部 AI 暴露 6 Toolsets / 34 个 MCP 工具并按 `read`/`write`/`full` 分级 | P0 | 用户要求 | AC-04 |
| R-05 | 提供 `abcy` 后台风格的 React 18 + Ant Design 5 工作台，支持浅色/深色与 `zh-CN`/`en` | P0 | 用户要求 | AC-05 |
| R-06 | 满足 DBX Store 上架要求：Manifest v1 校验、`.dbx-store.json`、MIT 协议、多平台 Release Workflow 与 `.dbxp` 打包 | P0 | 用户要求 | AC-06 |

## 5. 范围边界

### 5.1 本次包含
- 我的地盘、待办、指派给我的任务/Bug/需求
- 产品、产品计划、需求、项目、执行、任务（含工时）、Bug、用户、版本
- DBX MCP 桥接、控制面板、OpenSpec 工作流、单元测试、CI/CD 与 `.dbxp` 打包

### 5.2 本次不包含
- 测试用例/测试单全量 UI 管理、反馈/工单管理模块
- 任何内网 IP、默认账号密码硬编码
- 向 `t8y2/dbx-store` 实际提 PR 与官方私钥签名（需发布者仓库就绪后人工执行）

## 6. 冲突裁决

- 若 REST v1 与内置 JSON 在某功能上重叠（如列表/创建/编辑/删除），优先使用 REST v1；缺失的流转/历史/工时/待办使用内置 JSON。

## 7. 验收标准

| 编号 | 验收点 | 通过判据 |
|------|--------|----------|
| AC-01 | OpenSpec 校验 | `openspec validate --specs --strict` 与 `openspec status --change bootstrap-zentao-plugin-mvp` 均零错误通过 |
| AC-02 | 连接与双通道测试 | Go 单元测试覆盖 REST Token + 401 续期、Built-in JSON `getSessionID` + 登录 + 双层 JSON 解包 + 过期重登 + `detect-endpoint` |
| AC-03 | 主流程覆盖 | Sidecar RPC 与 UI 6 大视图均覆盖 R-03 列明的所有操作 |
| AC-04 | MCP 一致性与安全 | 自动化测试验证 `manifest.json` 与 `mcp/tools` 34 个工具 100% 一致，注解/Schema/脱敏合规 |
| AC-05 | UI 构建与沙箱规范 | `pnpm --dir ui-src run build` 成功输出 `ui/`、`base: "./"`、`DBX_UI_BUILD_SUCCESS`，无原生弹窗/外部 CDN |
| AC-06 | Manifest 与打包 | `manifest.json` 通过 Draft 2020-12 Schema 校验，且 `npx @dbx-app/plugin-cli package .` 生成干净 `.dbxp` 与 `.artifact.json` |

## 8. 依赖与风险

- 禅道 20.4 企业部署可能存在 SSO 登录或反代子路径，已通过 `session_cookie` 与 `context_path` / `detect-endpoint` 缓解。

## 9. 自检清单

- [x] 所有 R 编号有来源
- [x] 所有 AC 编号可一次性核验
- [x] 范围包含/不包含已双向声明
- [x] 未写入后续设计或实现细节
