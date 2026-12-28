# DBX Store 发布影响

## 1. 发布影响结论

本次为 `0.1.0` 首次发布基线，完成 DBX Store 全部工程准备（元数据、协议、图标、多平台 Release Workflow 与打包校验）。

## 2. Manifest 与 `.dbx-store.json`

- Plugin ID：`io.github.sav7ng.zentao`
- Publisher：`sav7ng`
- License：`MIT`
- Version：`0.1.0`
- Repository：`https://github.com/sav7ng/dbx-plugin-zentao`

## 3. 多平台 `.dbxp` 构建矩阵

| Target | Runner | 构建命令 | 状态 |
|--------|--------|----------|------|
| `darwin-arm64` | `macos-15` | `dbx-plugin package .` | 已配置（本地同步验证） |
| `darwin-x64` | `macos-15-intel` | `dbx-plugin package .` | CI Release Workflow 已配置 |
| `linux-x64` | `ubuntu-24.04` | `dbx-plugin package .` | CI Release Workflow 已配置 |
| `linux-arm64` | `ubuntu-24.04-arm` | `dbx-plugin package .` | CI Release Workflow 已配置 |
| `windows-x64` | `windows-2022` | `dbx-plugin package .` | CI Release Workflow 已配置 |

## 4. 国际化与文档

- `manifest.json` 与 `.dbx-store.json` 均提供完整英文默认与 `zh-CN` 本地化。
- `README.md` 提供安装、连接配置、MCP 接入与本地开发指南。

## 5. 发布前手工事项

| 编号 | 事项 | 责任角色 | 状态 | 验证证据 |
|------|------|----------|------|----------|
| RI-01 | 推送代码至公开 GitHub 仓库并打 `v0.1.0` Tag 触发 Release Workflow | 开发者 | 待处理 | 待完成 |
| RI-02 | 向 `t8y2/dbx-store` 提交 `publishers/sav7ng.json` 与 `candidates/io.github.sav7ng.zentao.json` PR | 开发者 | 待处理 | 待完成 |
| RI-03 | 在本机 DBX 桌面端实测连接团队禅道 20.4 与外部 AI MCP 调用 | 开发者 | 待处理 | 待完成 |

## 6. 不涉及说明

- 官方商店私钥与签名由 `dbx-store` 维护者受保护流水线负责，作者仓库不生成也不保存私钥。

## 7. 自检清单

- [x] 版本号语义化且首次发布
- [x] 包含 `LICENSE` 且排除 `.dbx-dev` 与敏感文件
- [x] 不提交 `.dbxp` 二进制或私钥进 Git
- [x] DBX Store 候选 PR 流程已说明
