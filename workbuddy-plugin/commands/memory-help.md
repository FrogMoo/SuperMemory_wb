---
description: 查看 SuperMemory 快捷指令与能力总览
---

请向用户简洁列出 SuperMemory WorkBuddy 版可用快捷指令：

- `/memory-ui` 打开本地 Web 管理台（话题集 / 分支会话与原文 / 记忆集合 / 需求 / 文件地图 / 固化能力 / 设置）
- `/memory-status` 查看当前工作区状态总览
- `/memory-topicsets` 列出话题集；`/memory-switch <名称|off>` 显式激活或取消激活
- `/memory-new <标题>` 新建并激活话题集
- `/memory-doctor` 只读话题集体检；`/memory-merge [apply]` 合并碎片话题集（默认预演）
- `/memory-organize [apply]` 整理记忆集合（默认预演）；`/memory-reqs` 查看/管理需求
- `/memory-wrap` 更新当前激活话题集的阶段梗概；`/memory-scan` 刷新文件地图；`/memory-export` 导出记忆文档
- `/memory-tools` 管理统一能力（知识面 `.workbuddy/capabilities/`；`sm_cap_doc` 读取、`sm_cap_run` 预演/执行）

WorkBuddy 宿主差异：派发/续跑与分支提问由 WorkBuddy 原生子代理（`sm-executor` / `sm-reviewer`）承担，完成后由 `SubagentStop` Hook 自动归档到 SuperMemory 派发台账与归档梗概；不再提供 DSH 专用的 `memory_dispatch` / `memory_resume` / `memory_raise_question` / `memory_questions` 以及 `/memory-model` / `/memory-resume` / `/memory-titles` 快捷指令。
