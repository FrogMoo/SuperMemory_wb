---
name: supermemory
description: SuperMemory 跨会话记忆、话题集、统一能力与子代理协同技能。当用户提及“之前说过/做过什么”、历史结论、项目约定、构建命令、固化能力、或要求记住某事、查询记忆历史、管理话题集、体检/整理记忆、打开记忆管理台时自动启用。
---

# SuperMemory 使用约定（WorkBuddy）

本工作区已接入 **SuperMemory** 跨会话持久化记忆与统一能力插件（独立本地库、按工作区严格隔离，并配备完整生命周期 Hooks 与原生子代理）。

## 1. 自动注入卡片说明
- 每轮对话开始时，`UserPromptSubmit` Hook 会按共享预算自动注入 `[supermemory-相关记忆]` / `[supermemory-相关话题]` / `[supermemory-相关话题候选]` / `[supermemory-相关能力]`；
- 执行工具过程中（每 N 步或遇到工具报错/高信号变化），`PostToolUse` Hook 会自动补充注入 `[supermemory-相关记忆补充]`（去重不刷屏）；
- 所有注入卡片仅供参考，与用户当前指令冲突时以当前指令为准；`[supermemory-相关话题候选]` 只是候选提示，不代表已切换话题集。

## 2. 先检索再作答（`memory_recall` / `memory_history`）
- 涉及历史结论、架构决策、项目约定、构建/测试命令、文件用途或“之前说过/做过什么”时，**先调用 `memory_recall`** 检索当前工作区记忆，再作答。
- 需要追溯结论演变过程时，调用 `memory_history`（支持按 `memoryId` 或 `key` 查询）。

## 3. 只记结论、不记流水账（`memory_remember`）
- 用户明确要求记住某事、或本轮得出值得跨会话保留的可复用事实/决策/约定/坑点时，调用 `memory_remember` 写入：
  - 必须提供 **`title`（≤48字）+ `tags`（3–8个短词）+ `text`（自包含正文）**；
  - 同 key 内容不同会自动升版并归档旧版本；
  - **禁止**写入过程流水账、临时调试步骤或工具调用日志。

## 4. 统一能力双面（`memory_toolize` / `sm_cap_doc` / `sm_cap_run`）
- 知识面落盘在 `<仓库>/.workbuddy/capabilities/<name>.md`，每轮只注入精简索引，正文通过 `sm_cap_doc` 按需加载（支持 `section` 参数只读指定小节）；
- 执行面通过 `sm_cap_run` 在工作区与 scope 门禁内运行：默认先走预演（`dryRunArg`），标记 `writeConfirm` 的写操作能力必须显式传 `confirm=true` 才真实执行；
- 管理能力与待接受提案调用 `memory_toolize`（或 `/memory-tools`）。

## 5. 原生子代理协同（`sm-executor` / `sm-reviewer`）
- 复杂实操或长链路任务可委派给内置子代理 `sm-executor`（执行）或 `sm-reviewer`（只读审阅/调研），完成后 `SubagentStop` Hook 会自动把交接摘要归档至 SuperMemory 台账与阶段摘要；
- 若用户在 `~/.workbuddy/supermemory/config.json` 开启了 `guard.hubReadonly: true`，主会话的直接写操作会被 `PreToolUse` 拦截并引导委派给 `sm-executor`。

## 6. 话题集、状态、导出与管理台
- **D2 激活语义**：自动归集/复用只记录成员关系与派发归属，永不改变当前激活话题集（`routing.activeTopicSetId`）。激活只来自用户显式 `@话题集名`、`/memory-switch <名称>`、`memory_new_topicset`（新建并激活）或 `memory_topicsets activate`；`/memory-switch off` 取消激活。不要在普通对话中自行切换话题集；
- **D7 索引卫生**：自动新建的话题集不会把用户原话写进摘要；启用外部轻量模型时由模型生成索引，未启用时标题之外的标签/摘要保持为空；
- 状态总览：`memory_status`（`/memory-status`）· 列表：`memory_topicsets`（`/memory-topicsets`）· 新建：`memory_new_topicset`（`/memory-new`）· 体检：`memory_doctor`（`/memory-doctor`）· 合并治理：`memory_merge`（`/memory-merge`）· 梗概更新：`memory_wrap`（`/memory-wrap`，仅当前激活或显式指定话题集）· 需求清单：`memory_reqs`（`/memory-reqs`）· 整理：`memory_organize`（`/memory-organize`）· 文件地图：`memory_scan`（`/memory-scan`）· 导出：`memory_export`（`/memory-export`）· 可视化管理台：`memory_ui`（`/memory-ui`）· 命令帮助：`/memory-help`。
- 可选外部轻量模型在 Web 管理台「设置」配置（OpenAI 兼容），保存即时生效；未配置时全部退回规则启发式，不影响离线可用性。
