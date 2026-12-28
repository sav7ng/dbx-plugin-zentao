# DBX Store 发布影响

> 至少必须做：判断 `.dbx-store.json`、多平台 `.dbxp` 构建、本地化、版本号和候选 PR 流程。  
> 禁止做：不得承诺未经审核或未签名的官方商店状态。  
> 验收口径：需要人工处理的发布事项有责任角色和验证方式。

## 1. 发布影响结论

## 2. Manifest 与 `.dbx-store.json`

## 3. 多平台 `.dbxp` 构建矩阵

| Target | Runner | 构建命令 | 状态 |
|--------|--------|----------|------|
| `darwin-arm64` | `macos-15` | `dbx-plugin package .` |  |
| `darwin-x64` | `macos-15-intel` | `dbx-plugin package .` |  |
| `linux-x64` | `ubuntu-24.04` | `dbx-plugin package .` |  |
| `linux-arm64` | `ubuntu-24.04-arm` | `dbx-plugin package .` |  |
| `windows-x64` | `windows-2022` | `dbx-plugin package .` |  |

## 4. 国际化与文档

## 5. 发布前手工事项

| 编号 | 事项 | 责任角色 | 状态 | 验证证据 |
|------|------|----------|------|----------|
| RI-01 |  |  | 待处理 |  |

## 6. 不涉及说明

## 7. 自检清单

- [ ] 版本号语义化递增且未复用旧版本
- [ ] 包含 `LICENSE` 且无 `.dbx-dev` 或敏感文件打包
- [ ] 不提交 `.dbxp` 二进制或私钥进 Git
- [ ] DBX Store 候选 PR 流程已说明
