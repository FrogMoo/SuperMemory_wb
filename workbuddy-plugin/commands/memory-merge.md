---
description: 合并碎片话题集（默认预演）
argument-hint: "[dry-run | apply] [--rename <标题>]"
---

根据用户输入参数调用 MCP 工具 `memory_merge`：
- 若用户明确传入 `apply`：传 `apply=true` 落库执行；
- 否则（默认）：传 `apply=false` 仅做只读预演，绝不擅自写库；
- 若附带 `--rename <标题>`，一并传入 `rename`。

将返回的 `reportText` 清晰呈现给用户。
