## ADDED Requirements

### Requirement: 禅道插件 MVP 核心能力基线
系统 MUST 提供面向禅道开源版 20.4 的 DBX 插件 MVP，包含 `zentao-plugin-workflow` OpenSpec 工作流、Go Sidecar 双通道客户端、34 个 MCP 工具、6 大 React/Ant Design 5 控制面板视图以及 DBX Store 多平台打包配置。

#### Scenario: 完整打包与校验
- **WHEN** 在仓库根目录执行 OpenSpec 校验、Manifest Schema 校验、Go 单元测试、UI 构建与 `dbx-plugin package .`
- **THEN** 所有命令 MUST 零错误通过且生成干净的未签名 `.dbxp` 与 `.artifact.json`
