# workbench-console Specification

## Purpose
定义 `dbx-plugin-zentao` 在 DBX 沙箱工作台中的 React 18 + Ant Design 5（`abcy` 后台风格）控制面板能力、主题与语言适配及安全交互规范。

## Requirements

### Requirement: 沙箱安全与主题双语适配
工作台 UI MUST 运行在 DBX 沙箱 iframe 内，采用 `MemoryRouter`、相对构建路径 `base: "./"`、本地打包资源，并实时响应 `window.dbxPlugin` 的浅色/深色主题与 `zh-CN`/`en` 语言切换。

#### Scenario: 切换 DBX 主题与语言
- **WHEN** 宿主派发 `dbx-plugin-env` 事件更新 `theme.appearance` 或 `locale`
- **THEN** 工作台 MUST 实时切换 Ant Design 主题算法与界面语言文案，无需刷新页面

#### Scenario: 禅道富文本安全渲染
- **WHEN** 展示需求描述、验收标准、任务描述或 Bug 重现步骤中的 HTML
- **THEN** 工作台 MUST 通过 `SafeHtml` 移除脚本、iframe 与内联事件处理器后渲染

### Requirement: 只读保护与编辑解锁开关
工作台 MUST 默认处于只读保护状态，所有创建、编辑、流转、登记工时与删除操作 MUST 经过顶部编辑模式开关解锁，且危险删除操作 MUST 使用 Ant Design 确认弹窗。

#### Scenario: 只读模式下尝试修改
- **WHEN** 用户处于只读保护状态
- **THEN** 写操作按钮与删除入口 MUST 保持禁用或提示先解锁编辑模式

### Requirement: 六大核心功能视图
工作台 MUST 提供我的地盘（`/`，含待办 CRUD 与指派给我的任务/Bug/需求）、产品与需求（`/stories`）、项目与执行（`/projects`）、任务管理（`/tasks`，含全状态流转与 `recordWorkhour` 登记工时）、Bug 管理（`/bugs`，含确认/指派/解决/关闭/激活与版本联动）及连接与 MCP 概览（`/mcp`）。

#### Scenario: 从执行列表下钻任务
- **WHEN** 用户在项目与执行页面点击某执行（迭代）的查看任务操作
- **THEN** 工作台 MUST 跳转至任务管理页面并自动选中对应项目与执行加载任务列表
