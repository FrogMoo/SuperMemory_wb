---
description: 显式切换或取消当前会话的激活话题集（支持名称或 off 取消）
argument-hint: "<话题集名称 | off>"
---

根据用户输入参数执行显式话题集切换：
- 若参数为 `off` / `none` / `取消`：调用 `memory_topicsets(action="deactivate")`；
- 若参数为空：先调用 `memory_topicsets(action="list")` 列出当前工作区可用话题集供用户选择；
- 否则调用 `memory_topicsets(action="activate", topicSet="<参数>")`。

把执行结果（含当前激活话题集或候选提示）直接告知用户。
