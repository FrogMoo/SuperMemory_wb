---
description: 查看或管理工作区待办需求
argument-hint: "[list | all | add <内容> | close <ID>]"
---

根据用户输入参数调用 MCP 工具 `memory_reqs`：
- 无参数或 `list`：调用 `memory_reqs(action="list")` 列出未完成需求；
- `all`：调用 `memory_reqs(action="list", includeClosed=true)`；
- `add <内容>`：调用 `memory_reqs(action="add", text="<内容>")`；
- `close <ID>`：调用 `memory_reqs(action="close", id="<ID>")`。

将结果以简洁清单展示给用户。
