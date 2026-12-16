---
description: 新建并激活一个话题集
argument-hint: "<话题集标题>"
---

若用户未提供标题，先询问标题；否则调用 MCP 工具 `memory_new_topicset`：
- `title` = 用户提供的标题（一句话可扫读）；
- `tags` / `summary` 可由用户输入补充；未提供时如已启用外部轻量模型会自动补齐索引。

将创建结果（标题、标签、是否已激活）简洁告知用户。
