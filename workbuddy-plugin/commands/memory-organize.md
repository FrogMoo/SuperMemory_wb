---
description: 整理记忆集合（默认预演）
argument-hint: "[preview | apply]"
---

检查用户输入参数：
- 若用户明确传入 `apply`：调用 `memory_organize(apply=true)` 执行整理；
- 否则（默认）：调用 `memory_organize(apply=false)` 执行只读预演，绝不擅自写库。

把返回的 `reportText` 清晰展示给用户。
