# 需求复杂度评估

> 至少必须做：评估 PLS、给出 Review Mode、列出阻断项和 DBX 插件影响面。  
> 禁止做：不得写实现方案、不得硬编码内网地址或凭据。  
> 验收口径：明确是否允许继续生成 `01-requirements-summary.md`。

## 1. Change 元信息

| 字段 | 内容 |
|------|------|
| Change ID |  |
| 需求标题 |  |
| 起草日期 |  |
| 评估人 |  |

## 2. 需求概览

## 3. 前置门禁结论

- 结论：允许继续 / 暂不允许继续生成 01-requirements-summary.md
- Review Mode：lean / standard / full
- 主要原因：

## 4. 来源与裁决

## 5. PLS 复杂度评估

| 维度 | 分值 | 依据 |
|------|------|------|
| Point |  |  |
| Line |  |  |
| Surface |  |  |
| Risk |  |  |

- PLS Score = P + 2L + 3S + R：
- 等级：C1 / C2 / C3 / C4 / C5
- 置信度：

## 6. DBX 插件影响面检查

| 影响面 | 是否涉及 | 说明 |
|--------|----------|------|
| `manifest.json` / 权限 / 连接字段 |  |  |
| Go Sidecar / JSON-RPC 路由 |  |  |
| 禅道 20.4 双通道（REST v1 / Built-in JSON） |  |  |
| MCP 工具清单与 `read`/`write`/`full` 权限 |  |  |
| React + Ant Design 5 工作台 UI |  |  |
| 明暗主题 / `zh-CN` & `en` 国际化 |  |  |
| Secret Store / CSP / 沙箱 / XSS |  |  |
| DBX Store 元数据 / 多平台 `.dbxp` 打包 |  |  |

## 7. 拆分建议

## 8. 自检清单

- [ ] PLS 评分和 Review Mode 已给出
- [ ] 阻断项已明确
- [ ] DBX 插件专用影响面已逐项检查
- [ ] 未硬编码内网 IP 或真实凭据
