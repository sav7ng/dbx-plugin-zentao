# store-packaging Specification

## Purpose
定义 `dbx-plugin-zentao` 满足 DBX Store 审核上架要求的 Manifest、商店元数据、开源协议、CI/CD 多平台打包与零硬编码规范。

## Requirements

### Requirement: Manifest v1 与商店元数据合规
系统 MUST 提供通过 DBX `manifest.schema.json`（JSON Schema Draft 2020-12）严格校验的 `manifest.json`，以及包含中英文文案、图标、标签、权限与 `MIT` 协议的 `.dbx-store.json` 与 `LICENSE`。

#### Scenario: Schema 严格校验通过
- **WHEN** 使用 Draft 2020-12 校验器校验 `manifest.json`
- **THEN** MUST 返回零错误且不包含未声明字段

### Requirement: 可复现多平台 `.dbxp` 打包
系统 MUST 通过 `dbx-plugin.toml` 与 GitHub Actions Release 工作流生成未签名候选 `.dbxp` 与 `.artifact.json`，且产物中不得包含 `.dbx-dev/`、`ui-src/node_modules/` 或敏感凭据。

#### Scenario: 本地执行打包命令
- **WHEN** 执行 `npx @dbx-app/plugin-cli package .`
- **THEN** `dist/` 目录 MUST 生成对应目标平台的 `.dbxp` 与 `.artifact.json` 文件
