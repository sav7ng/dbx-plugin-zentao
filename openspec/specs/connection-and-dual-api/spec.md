# connection-and-dual-api Specification

## Purpose
定义 `dbx-plugin-zentao` 的连接配置、端点探测以及面向禅道开源版 20.4（兼容 16.5–20.x）的 RESTful API v1 与内置页面 JSON 双通道适配行为。

## Requirements

### Requirement: 连接凭据托管与双通道会话建立
系统 MUST 通过 DBX `connection-provider` 收集连接信息，将密码、`api_token` 与 `session_cookie` 托管于 DBX Secret Store，并在 Go Sidecar 内建立 RESTful API v1（`/api.php/v1`）与内置页面 JSON 接口（`/index.php?m=...&t=json`）双通道会话。

#### Scenario: 账号密码成功连接双通道
- **WHEN** 用户配置合法的禅道地址、端口、协议、上下文路径、账号和密码并执行连接
- **THEN** Sidecar MUST 通过 `POST /api.php/v1/tokens` 获取 Token，并尝试通过 `m=api&f=getSessionID&t=json` 与 `m=user&f=login&t=json` 建立 `zentaosid` 会话，同时返回当前用户 `profile` 与双通道状态

#### Scenario: 仅开放 RESTful API v1 时优雅降级
- **WHEN** RESTful API v1 登录成功但内置页面 JSON 接口登录失败或被禁用
- **THEN** 系统 MUST 保持连接可用，标记 `pageApiAvailable` 为 `false`，并返回可供控制面板展示的诊断说明

#### Scenario: 令牌或会话过期自动续期
- **WHEN** RESTful API v1 返回 HTTP `401` 或内置页面 JSON 接口返回未登录状态/登录页 HTML
- **THEN** Sidecar MUST 在互斥锁保护下自动重新登录一次并重试当前请求

#### Scenario: 隧道运行时端点优先
- **WHEN** DBX 传入 `runtime.host` 与 `runtime.port`
- **THEN** Sidecar MUST 优先使用 `runtime.host` 与 `runtime.port` 建立 HTTP/HTTPS 连接，以透明支持 SSH 与代理隧道

### Requirement: 禅道端点自动探测
系统 MUST 提供 `connection/action` 中的 `detect-endpoint` 动作，用于在常见上下文路径上自动识别禅道实例。

#### Scenario: 自动识别根路径或子路径
- **WHEN** 用户在连接表单点击自动探测路径
- **THEN** Sidecar MUST 探测当前配置路径及 `/`、`/zentao`，验证 REST v1 或内置 JSON 响应后返回 `fieldValues` 以回填 `scheme` 与 `context_path`

### Requirement: 双层 JSON 与柔性字段解码
系统 MUST 正确解包禅道内置页面 JSON 接口的 `{status, data, md5}` 双层包裹，并兼容数字/字符串混用、空数组替代对象及用户字段多态结构。

#### Scenario: 双层编码 data 正常解包
- **WHEN** 禅道内置 JSON 接口返回 `data` 为 JSON 字符串
- **THEN** 客户端 MUST 执行二次 JSON 解码并返回结构化业务数据
