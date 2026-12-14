---
description: 记忆集合整理（默认仅只读预演；传入 apply 才真实执行）
argument-hint: "[preview | apply]"
---

检查用户输入参数：
- 若用户明确传入 `apply`：调用 `memory_organize(apply=true)` 执行整理；
- 否则（默认）：调用 `memory_organize(apply=false)` 执行只读预演，绝不擅自写库。

把返回的 `reportText` 清晰展示给用户。
