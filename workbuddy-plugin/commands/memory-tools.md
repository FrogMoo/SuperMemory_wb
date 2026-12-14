---
description: 查看或管理当前工作区的统一能力（知识面 .workbuddy/capabilities/*.md + 执行面 sm_cap_run）与待接受提案
argument-hint: "[list | refresh | cleanup]"
---

根据用户输入参数调用 MCP 工具 `memory_toolize`：
- 无参数或 `list`：调用 `memory_toolize()` 列出当前工作区全部能力（可执行 / 仅知识 / 健康度）与待接受提案；
- `refresh`：调用 `memory_toolize(refreshBuiltin=true)` 刷新内置能力并查看健康度；
- `cleanup`：调用 `memory_toolize(cleanup=true)` 清理历史壳子与过期提案。

把结果清晰呈现给用户；如需读取某项能力正文，可提示使用 `sm_cap_doc`。
