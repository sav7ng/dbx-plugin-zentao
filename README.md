<p align="center">
    <a href="https://github.com/sav7ng/dbx-plugin-zentao" target="_blank" rel="noopener noreferrer">
        <img width="96" src="./assets/plugin.svg" alt="dbx-plugin-zentao logo" />
    </a>
</p>

<p align="center"><b>dbx-plugin-zentao</b>，面向禅道开源版 20.4+ 的 DBX 控制面板与 MCP 桥接插件。</p>
<p align="center">
<a href="https://github.com/sav7ng/dbx-plugin-zentao/releases"><img alt="GitHub release" src="https://img.shields.io/github/release/sav7ng/dbx-plugin-zentao.svg?style=flat-square&include_prereleases" /></a>
<a href="https://github.com/sav7ng/dbx-plugin-zentao/commits"><img alt="GitHub last commit" src="https://img.shields.io/github/last-commit/sav7ng/dbx-plugin-zentao.svg?style=flat-square" /></a>
<a href="https://github.com/sav7ng/dbx-plugin-zentao/actions"><img alt="GitHub Workflow Status" src="https://img.shields.io/github/actions/workflow/status/sav7ng/dbx-plugin-zentao/ci.yml?branch=main&style=flat-square" /></a>
<a href="./LICENSE"><img alt="License" src="https://img.shields.io/github/license/sav7ng/dbx-plugin-zentao.svg?style=flat-square" /></a>
<img alt="ZenTao 20.4+" src="https://img.shields.io/badge/ZenTao-20.4%2B-2563eb?style=flat-square" />
<img alt="MCP 40 Tools" src="https://img.shields.io/badge/MCP-40%20Tools-0ea5e9?style=flat-square" />
<br />
<a href="https://dbxio.com">DBX 官网</a> ·
<a href="https://github.com/t8y2/dbx-store">DBX 插件商店</a> ·
<a href="#sav7ng-dbx-插件矩阵">sav7ng 插件矩阵</a> ·
<a href="https://github.com/sav7ng/dbx-plugin-zentao/releases">Releases</a> ·
<a href="https://github.com/sav7ng/dbx-plugin-zentao/issues">提交反馈</a>
</p>

---

## dbx-plugin-zentao 是什么？

`dbx-plugin-zentao` 是一款专为 [DBX](https://dbxio.com) 打造的开源禅道原生插件，通过 **Go Native Sidecar 双通道适配器** 同时对接禅道 **RESTful API v1** 与 **内置页面 JSON 接口**。无需离开 DBX，即可在可视化控制面板中完成日常研发协作，并通过 **DBX MCP Server** 将禅道能力安全暴露给 Claude Code、Cursor、Windsurf 等外部 AI 客户端与 DBX 内置 AI 助手。

- **Plugin ID**：`io.github.sav7ng.zentao`
- **External MCP Prefix**：`dbx_zentao__*`
- **Publisher**：`sav7ng`

## 界面预览

### 浅色主题

<p align="center">
    <img src="./docs/images/preview-light.png" alt="dbx-plugin-zentao 浅色主题预览" width="100%" />
</p>

### 深色主题

<p align="center">
    <img src="./docs/images/preview-dark.png" alt="dbx-plugin-zentao 深色主题预览" width="100%" />
</p>

## 快速开始

### 1. 安装插件

在 **DBX 插件中心（DBX Marketplace）** 中搜索 `sav7ng` 或 `ZenTao` 一键安装正式签名版本，或前往 [GitHub Releases](https://github.com/sav7ng/dbx-plugin-zentao/releases) 下载对应平台与架构的 `.dbxp` 安装包：

| 平台 | 安装包目标 |
| :--- | :--- |
| Windows x64 | `windows-x64` |
| macOS Apple Silicon | `darwin-arm64` |
| macOS Intel | `darwin-x64` |
| Linux x64 | `linux-x64` |
| Linux ARM64 | `linux-arm64` |

**导入本地未签名开发包时，请先在 DBX 插件中心开启「允许安装未签名开发包」。请务必选择与当前操作系统匹配的 `.dbxp` 包，避免跨平台二进制无法启动。**

### 2. 配置禅道连接

在 DBX 侧边栏新建 **禅道（ZenTao）** 连接：

- **主机或 URL**：填写主机名/IP，或直接粘贴完整的禅道地址（支持点击「自动探测禅道路径」自动识别 `/` 与 `/zentao`）。
- **账号 / 密码**：推荐使用，Sidecar 会自动换取 REST v1 `Token` 并复用建立 `zentaosid` 页面会话；所有凭据均加密托管在 DBX Secret Store 中。
- **REST API Token（可选）**：适用于已签发 `/api.php/v1` Token 的场景。
- **浏览器会话 Cookie（可选）**：适用于启用了 SSO 或验证码的企业禅道实例，粘贴已登录 Cookie 即可复用内置页面 JSON 接口。

### 3. 接入外部 AI（MCP）

在 DBX **设置 → MCP → 能力** 中找到 `ZenTao` 插件，按需勾选工具组并授权 `read` / `write` / `full` 权限后，外部 AI 客户端即可通过 DBX MCP 直接调用 `dbx_zentao__*` 工具：

- 查询与报告：`dbx_zentao__my_dashboard`、`dbx_zentao__my_assigned_items`、`dbx_zentao__generate_work_report`、`dbx_zentao__get_unread_message_count`、`dbx_zentao__list_messages`
- 研发查询：`dbx_zentao__list_products`、`dbx_zentao__list_stories`、`dbx_zentao__list_tasks`、`dbx_zentao__list_bugs`
- 流转与工时：`dbx_zentao__transition_task`、`dbx_zentao__record_task_workhour`、`dbx_zentao__transition_bug`

## 核心功能

**控制面板（Workbench）**：基于 React 18 + Ant Design 5 构建，运行在 DBX 沙箱工作台中

- [x] **我的地盘、动态与消息**：默认选中「指派给我的任务」，支持待办（Todo）增删改与状态流转；内置「我的动态」时间线（7 个时间维度、隐藏登录/退出、按日期折叠分组、对象快捷跳转）；顶部右上角通知铃铛弹窗与独立「消息中心」页面（未读/全部标签、未读角标、单条/全部已读、标为未读、清空已读/全部、关联对象跳转）
- [x] **研发主流程**：覆盖产品与需求、项目与执行（支持一键下钻任务）、任务管理与工时登记（`recordWorkhour`）、Bug 跟踪（确认 / 指派 / 解决 / 关闭 / 激活）及操作历史
- [x] **高效列表体验**：所有主流程列表默认按当前登录账号筛选，全部数据表支持点击表头列排序，并保留一键清空与姓名/账号模糊搜索
- [x] **安全与主题适配**：默认处于只读保护模式（顶部开关解锁编辑），自适应 DBX 浅色/深色主题与 `zh-CN` / `en` 双语，左下角显示版本号与开源仓库入口

**MCP 能力（6 Toolsets · 40 Tools）**：严格按最小权限分级，凭据永不经过模型

- [x] **只读（`read` · 21 个）**：标记 `readOnlyHint: true`，涵盖个人、动态、日报/周报/月报生成、消息计数与列表、产品、项目、执行、任务、Bug、用户与版本查询
- [x] **读写流转（`write` · 14 个）**：支持创建、编辑、指派、状态流转、消息已读/未读标记、备注与任务工时登记
- [x] **高危删除（`full` · 5 个）**：标记 `destructiveHint: true`，默认受 DBX 高危权限管控

| Toolset | 说明 | 工具数量 |
| :--- | :--- | :---: |
| `my` | 我的地盘、动态、日报/周报/月报生成、消息中心与待办 CRUD/流转 | 14 |
| `products` | 产品、产品计划与需求全流程 | 8 |
| `projects` | 项目与执行（迭代/阶段）查询 | 3 |
| `tasks` | 任务 CRUD、状态流转与 `recordWorkhour` 工时登记 | 7 |
| `bugs` | Bug CRUD 与 `confirm` / 解决 / 关闭 / 激活 | 6 |
| `users` | 团队用户目录与项目/执行版本查询 | 2 |

**禅道 20.4 双通道与安全架构**：零硬编码内网地址与凭据

- [x] **REST v1 + 内置 JSON 双通道**：自动按位置保序编码禅道 GET 路由参数，正确解包双层 JSON 响应并兼容 20.4 异构字段
- [x] **会话稳健与降级**：优先复用 REST Token 作为 `zentaosid`，遇 `401`/登录页自动续期重登；非管理员账号自动从内置 JSON 提取团队用户列表；仅开放 REST v1 时优雅降级并提示诊断信息
- [x] **沙箱与脱敏**：前端采用 `MemoryRouter` 与相对资源路径 `base: "./"`，禅道富文本经 `SafeHtml` 清洗，日志仅输出至 `stderr` 且自动脱敏

## sav7ng DBX 插件矩阵

`sav7ng` 出品的 DBX 插件遵循统一的设计与工程规范：**统一的「珠白陶瓷 × 同心微距光边」家族视觉规范**、**原生融合 DBX 浅/深色极简主题**、**纯 Go Native Sidecar 架构**、**最小权限分级的 MCP 工具集**，开箱即用并支持通过 AI 客户端跨插件联动编排，构建一站式研发协作与运维工作台。

| Logo | 插件 | 适用平台 | 核心能力 | MCP 工具 | 状态 |
| :---: | :--- | :--- | :--- | :---: | :---: |
| <a href="https://github.com/sav7ng/dbx-plugin-zentao"><img src="./assets/plugin.svg" width="32" height="32" alt="dbx-plugin-zentao" /></a> | **[dbx-plugin-zentao](https://github.com/sav7ng/dbx-plugin-zentao)**（当前项目） | ZenTao 20.4+ | 我的地盘、工作报告、消息中心、需求/项目/执行/任务工时、Bug 跟踪 | 40 | 已上架 DBX Store |
| <a href="https://github.com/sav7ng/dbx-plugin-xxl-job"><img src="https://raw.githubusercontent.com/sav7ng/dbx-plugin-xxl-job/main/assets/plugin.svg" width="32" height="32" alt="dbx-plugin-xxl-job" /></a> | **[dbx-plugin-xxl-job](https://github.com/sav7ng/dbx-plugin-xxl-job)** | XXL-JOB 2.3.x / 2.4.0 / 3.x | 可视化控制台、任务调度与实时日志查看、AI 发版编排 | 27 | 已上架 DBX Store |
| <a href="https://github.com/sav7ng/dbx-plugin-jenkins"><img src="https://raw.githubusercontent.com/sav7ng/dbx-plugin-jenkins/main/assets/plugin.svg" width="32" height="32" alt="dbx-plugin-jenkins" /></a> | **[dbx-plugin-jenkins](https://github.com/sav7ng/dbx-plugin-jenkins)** | Jenkins 2.x LTS / Weekly | Folder/Multibranch、参数化构建、Pipeline 阶段、实时增量日志、发版门禁与波次触发 | 24 | 已上架 DBX Store |
| <a href="https://github.com/sav7ng/dbx-plugin-kubernetes"><img src="https://raw.githubusercontent.com/sav7ng/dbx-plugin-kubernetes/main/assets/plugin.svg" width="32" height="32" alt="dbx-plugin-kubernetes" /></a> | **[dbx-plugin-kubernetes](https://github.com/sav7ng/dbx-plugin-kubernetes)** | Kubernetes 1.24+ | 集群概览、工作负载/回滚/HPA、节点驱逐与标签、Pod 分页与指标/实时日志与终端、本机端口转发、ConfigMap 增删改/TLS 预警、Quotas/RBAC/NetworkPolicy、CRD/Helm v3 只读、YAML 新建与 Diff、发版门禁 | 38 | 开源发布 |
| 🧩 | **更多研发 / 运维插件** | — | 持续按同一视觉与 MCP 联动规范扩展 | — | Coming Soon |

> **跨插件 AI 联动示例**：在 DBX AI 助手或 Claude Code / Cursor 中同时启用 `dbx-plugin-zentao`、`dbx-plugin-jenkins`、`dbx-plugin-kubernetes` 与 `dbx-plugin-xxl-job` 后，可一句话串联**「查询禅道待发布任务 → 触发 Jenkins 发版流水线并等待构建终态 → 在 Kubernetes 执行集群就绪门禁与安全滚动更新 → 检查执行器健康度并启停/触发 XXL-JOB 任务、追踪实时日志 → 回写禅道任务状态、工时与今日工作日报」**。

关注 [github.com/sav7ng](https://github.com/sav7ng) 获取后续同系列 DBX 插件更新。

## 本地开发与打包

```bash
# 1. Go Sidecar 单元测试与静态检查
cd backend && go test -v -race ./... && go vet ./...

# 2. 安装并构建 React 工作台（输出到 ui/ 并打印 DBX_UI_BUILD_SUCCESS）
pnpm --dir ui-src install
pnpm --dir ui-src run build

# 3. 启动 DBX Dev-Host 本地调试
npx @dbx-app/plugin-cli dev --path . --port 5190

# 4. 打包当前平台的未签名候选 .dbxp 包
npx @dbx-app/plugin-cli package .

# 5. 在 macOS/Linux 上交叉打包 Windows x64 本地测试包
node scripts/package-target.mjs --target windows-x64
```

**说明：`@dbx-app/plugin-cli package .` 仅构建当前宿主机平台包；正式提交 DBX Store 时通过 `.github/workflows/plugin-release.yml` 在各原生 OS Runner 上分别构建。**

## 生态与相关资源

- **DBX 宿主仓库**：[t8y2/dbx](https://github.com/t8y2/dbx)
- **DBX 官方插件商店**：[t8y2/dbx-store](https://github.com/t8y2/dbx-store)
- **DBX 插件开发文档**：<https://dbxio.com/cn/docs/plugin-development>
- **禅道 REST API 文档**：<https://www.zentao.net/book/api/1397.html>

## 许可证

[![license](https://img.shields.io/github/license/sav7ng/dbx-plugin-zentao.svg?style=flat-square)](./LICENSE)

`dbx-plugin-zentao` 使用 [Apache-2.0](./LICENSE) 协议开源，请遵守开源协议。

## 贡献

欢迎通过 [Issues](https://github.com/sav7ng/dbx-plugin-zentao/issues) 反馈问题或提交 Pull Request。提交改动前请确保以下校验全部通过：

1. `cd backend && go test -v -race ./... && go vet ./...`
2. `pnpm --dir ui-src run build`
3. 严禁提交任何内网 IP、真实账号、Token 或 Cookie

<a href="https://github.com/sav7ng/dbx-plugin-zentao/graphs/contributors"><img src="https://contrib.rocks/image?repo=sav7ng/dbx-plugin-zentao" alt="Contributors" /></a>
