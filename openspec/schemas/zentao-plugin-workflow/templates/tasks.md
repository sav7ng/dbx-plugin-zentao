# 任务清单

> 至少必须做：任务可勾选、关联 R/AC、精确到文件/模块，并包含验证任务。  
> 禁止做：不得把未来 Sprint 当作当前实现范围。  
> 验收口径：apply 能逐项执行并更新复选框。

## 1. 元信息

| 字段 | 内容 |
|------|------|
| Change ID |  |
| 当前 Sprint |  |
| 关联计划 | `07-iteration-plan.md` |

## 2. 当前 Sprint 目标

## 3. 实施任务

- [ ] 3.1 （R- / AC-）新增/修改 `path/to/file`：具体动作。

## 4. 未来 Sprint 任务

- [ ] 暂无 / 列出但不提前实现。

## 5. 验证任务

- [ ] 5.1 运行 `openspec validate --specs --strict`。
- [ ] 5.2 校验 `manifest.json` 符合 DBX `manifest.schema.json`。
- [ ] 5.3 运行 `cd backend && go test -v -race ./... && go vet ./...`。
- [ ] 5.4 运行 `pnpm --dir ui-src run build` 并确认输出 `DBX_UI_BUILD_SUCCESS`。
- [ ] 5.5 运行 `npx @dbx-app/plugin-cli package .` 并检查 `.dbxp` 包内容。
- [ ] 5.6 记录 Dev-Host 与 DBX 桌面端实机/MCP 手工验收指引。

## 6. Definition of Done

- [ ] 当前 Sprint 任务全部完成
- [ ] 验证任务有真实输出证据
- [ ] specs 与实现一致
- [ ] 无硬编码内网地址、凭据或敏感构建产物
