# WorkBuddy 版与 DSH 版 SuperMemory 全量功能核对矩阵

> 基准：DSH 版仓库 `https://github.com/FrogMoo/SuperMemory`，最新核对提交 `6f846ab`（v1.9.0，2026-12-16，DSH 0.3.0-rc.2 适配）。
> 被核对版本：本工作区 `F:\10-SuperMemory_wb` WorkBuddy 插件（共享核心引擎 + `src/adapters/workbuddy/*`）。
> 说明：WorkBuddy 与 DSH 是不同宿主。DSH 的会话/PTC/模型服务等宿主能力在 WorkBuddy 不存在，这类条目记为「宿主不适用」，并说明 WorkBuddy 的替代实现；其余可迁移能力全部对齐。

## 1. 核对结论摘要

- 记忆存储、版本、检索、话题集、集合、文件地图、需求、归档、能力知识面、导入导出、Web 管理台等**共享核心**与 DSH 同源；本轮补齐了 WorkBuddy 适配层未接通的 **外部 LLM 桥**、**检索 rerank 接线**、**`memory_history.limit`**、**自动话题集 D2/D7 语义**、**`memory_wrap` 误写首集**、**`memory_status` 工作区/统计口径**、**能力工具参数**、**`PreCompact` Hook 声明** 等问题。
- DSH v1.9.0 的改动主要是 DSH 0.3 宿主类型/工具注册/派发恢复（`ctx.tools.include`、`agentPresets`、`installModelSelection`、`branchCapabilityProfile` 等），WorkBuddy 无这些宿主 API，属于「宿主不适用」；不复制会破坏 WorkBuddy 自包含形态的 DSH 宿主代码。
- WorkBuddy 以 **Local Daemon（单写者）+ stdio MCP + 生命周期 Hooks + 原生子代理 + 独立 Web 管理台** 构成完整能力闭环；DSH 的 `memory_dispatch` / `memory_resume` / 分支提问 / 模型选择等由宿主会话栈提供，WorkBuddy 用原生 `sm-executor` / `sm-reviewer` 子代理 + `SubagentStop` 自动归档替代，无法提供等价实时分支/relay。

## 2. 全量核对矩阵

| 领域 | 功能项 | DSH 实现位置 | WorkBuddy 实现位置 | 状态 | 说明 / 修复 |
|---|---|---|---|---|---|
| 存储 | 19 表 schema、工作区隔离、版本兼容 | `src/schema.ts`, `src/store.ts` | 同源 + `src/adapters/store/file-store.ts` | ✅ 正常 | WorkBuddy 文件库同一 zod v2 schema，v1/v2 可读 |
| 记忆 | 写入、key 升版、历史快照、集合归属、原子拆分 | `src/tools/memory-handlers.ts`, `memory-versions.ts`, `memory-collections.ts`, `memory-split.ts` | 同源 + `tool-runner.ts` | 🛠 已修复 | 原传入 `undefined ctx`，LLM 集合判定/拆分永不触发；现经 `llm.ts` 接通 |
| 检索 | L0 清洗 + CJK bigram + BM25 + 集合重排 + 条件 rerank + 诊断 | `src/retrieval-plan.ts`, `rerank-model.ts`, `recall.ts` | 同源 + `tool-runner.ts` / `hooks.ts` | 🛠 已修复 | 原 rerank runner 未接入（工具与 Hook 都缺 ctx/runner）；现工具与首轮/过程内召回均接入 |
| 历史 | `memory_history` 按 key/id、limit | `src/tools.ts` | `tool-runner.ts` | 🛠 已修复 | 工具 schema/分发此前缺 `limit` 参数，现补上并测试 |
| 话题集 | 列表/显式激活/取消/新建、D1–D7 统一规划 | `topicset-plan.ts`, `topicset-turn.ts`, `topicset-actions.ts` | `hooks.ts`, `tool-runner.ts` | 🛠 已修复 | D1/D3–D6 复用共享核心；D2/D7 此前被 Hook 自动路径破坏：现自动归集/复用不再写 `routing.activeTopicSetId`，不再把用户原话当自动摘要 |
| 话题集 | 自动新建索引形状（LLM） | `topicset-handlers.ts` / `topic-shape.ts` | `hooks.ts` / `tool-runner.ts` / `webui.ts` | 🛠 已修复 | 新建缺省标签/摘要时调用共享 `fillTopicShapeOnCreate`；无模型时保持空，失败静默降级 |
| 话题集 | 梗概更新 `memory_wrap` | `commands.ts`（仅当前激活集） | `tool-runner.ts` | 🛠 已修复 | 原无激活时会回退写「第一个话题集」；现必须显式 `topicSetId` 或当前激活集，否则报错 |
| 话题集 | 体检 `memory_doctor` / 合并 `memory_merge` / 整理 `memory_organize` | `topicset-doctor.ts`, `topicset-merge.ts`, `memory-organize.ts` | `tool-runner.ts` + 命令 | ✅ 正常 | 共享核心；默认预演，显式 apply 才落库 |
| 话题集 | 默认模型 `memory_set_model` | `src/tools.ts`, `model.ts` | 无对应 | ➖ 宿主不适用 | WorkBuddy 会话模型由宿主管理，插件不能 select 模型；`defaultModel` 字段随库同步但不驱动宿主 |
| 话题集 | `/memory` 家族命令 | `src/commands.ts`（17 项） | `workbuddy-plugin/commands/`（14 项） | 🛠 已修复 | 新增 `/memory-new`、`/memory-topicsets`、`/memory-scan`、`/memory-help`；`model`/`resume`/`titles` 依赖 DSH 宿主，不提供并写明 |
| 注入 | 注入卡统一标题与来源 `injection-titles.ts` | `src/injection-titles.ts`、`source.ts` | `hooks.ts` / `recall.ts` 等同源 | ✅ 正常 | 卡片首行 `[supermemory-相关*]` 与注册表一致；插件提示为功能卡 |
| 注入 | `UserPromptSubmit` 首轮召回 + 话题规划 + 能力索引 + 分支卡 + 共享预算 | `src/prestep.ts`, `route.ts`, `recall.ts` | `hooks.ts` `handleUserPromptSubmit` | ✅ 正常 | 共享 D1–D7 / R63 / `allocateSharedBudget`；补 rerank 接线 |
| 注入 | `PostToolUse` 过程内再召回 + 去重 + 预算 | `src/prestep.ts`, `inrequest.ts` | `hooks.ts` `handlePostToolUse` | ✅ 正常 | 共享 tracker/`planRecall`，已接入 rerank |
| 注入 | `SessionStart` 记忆约定 | `src/index.ts` | `hooks.ts` `handleSessionStart` | ✅ 正常 | `[supermemory-plugin-prompt]` |
| 注入 | `PreToolUse` 可选中枢只读护栏 | `src/role-guard.ts` / `hub-policy.ts` | `hooks.ts` `handlePreToolUse` | ✅ 正常 | 主会话拦截写工具，子代理放行；`guard.hubReadonly` 默认 false |
| 注入 | `Stop`/`SessionEnd`/`PreCompact` 增量维护 | `src/maintenance.ts` | `hooks.ts` / `workbuddy-plugin/hooks/hooks.json` | 🛠 已修复 | 原 `hooks.json` 未声明 `PreCompact`（handler 已实现）；现已接线。收集/需求抽取与游标幂等正常 |
| 记忆集合 | 集合写策略、整理、面板/管理台共用 | `memory-collections.ts`, `memory-organize.ts` | 同源 + `webui.ts` | ✅ 正常 | WebUI 写入与 `memory_remember` 共用 profile 策略；现已带 LLM ctx |
| 文件地图 | 扫描、角色标注、hash 失效、导出 | `filemap.ts`, `export.ts` | 同源 + `tool-runner.ts` | ✅ 正常 | 扫描/导出测试通过 |
| 需求 | 抽取、登记、关闭/重开、导出 | `requirements.ts` | 同源 + `tool-runner.ts` | ✅ 正常 | `memory_reqs` 补充工具，按工作区过滤 |
| 派发 | `memory_dispatch` 异步派发 / 并行组 / 用途复用 / relay | `dispatch.ts`, `group.ts`, `observe.ts`, `relay-text.ts` | 无 MCP 派发；`SubagentStop` 归档原生子代理 | ➖ 宿主不适用 | WorkBuddy 无编程式创建/唤醒带 relay 的会话；由原生 Agents 替代；归档写 `dispatches`/`episodes`，去重幂等 |
| 派发 | `memory_resume` 中断续跑、失败换模型恢复 | `resume.ts`, `reconcile.ts`, panel sessions | 无 | ➖ 宿主不适用 | WorkBuddy 无法由插件恢复宿主子代理会话；管理台只读查看归档与 `.jsonl` 原文 |
| 派发 | 分支问题 `memory_raise_question` / `memory_questions` 与统一裁决 | `questions.ts`, `tools/collab-handlers.ts` | 无 | ➖ 宿主不适用 | WorkBuddy 原生子代理同步返回主会话；问题由主对话直接询问；questions 表随库兼容 |
| 派发 | 分支失败诊断、忽略失败、能力档位保留 | `branch-meta.ts`, panel branch-detail, v1.9 `branch-profile` | `SubagentStop` 归档 `capability` 字段；WebUI 分支详情 | ✅ 正常（只读） | WorkBuddy 无失败恢复操作，归档展示能力档位（sm-reviewer=read / sm-executor=full） |
| 会话命名 | R59 session-title 服务、80B、重命名/恢复 | `src/session-title/`, `session_titles` | 表随库兼容；原生会话标题由 WorkBuddy 管理；分支名可在 WebUI 重命名 | ✅ 正常（适配） | 不控制宿主会话标题；WebUI 的 branch/update 同步派发/成员/归档标题 |
| 模型 | `memory_set_model`、六档模型解析、思考强度、模型错误恢复 | `model.ts`, `model-resolve.ts`, `model-errors.ts`, `hub-model-repair.ts` | 无宿主模型控制；外部 LLM 配置经 WebUI | ➖ 宿主不适用 + ✅ 设置可用 | WorkBuddy 会话模型由宿主决定；`config.llm` 供核心 LLM 辅助，设置保存即时生效 |
| 统一能力 | `memory_toolize` 提案/注册/启停/刷新/清理、知识面事实块、健康度 | `tools/capability-handlers.ts`, `capability.ts`, `toolize.ts` | 同源 + `tool-runner.ts` | 🛠 已修复 | 补 `doc` / `whenToUse` 工具参数；传入 LLM core ctx；知识面根 `.workbuddy/capabilities`；无宿主注册时执行面由 `sm_cap_run` 承接 |
| 统一能力 | `sm_cap_doc` 按需读取、loadCount、section | `src/tools.ts`, `capability/index-doc.ts` | `tool-runner.ts` | ✅ 正常 | 按工作区隔离；停用/不存在明确报错 |
| 统一能力 | 执行面默认预演、`writeConfirm` 需 `confirm=true`、scope/工作区门禁 | `capability/executor.ts` | `tool-runner.ts` `sm_cap_run` | ✅ 正常 | 与 DSH 相同语义；WorkBuddy 以通用 `sm_cap_run` 替代动态 `sm_cap_*` 工具注册 |
| 统一能力 | 能力索引卡、相关性排序、共享预算 | `capability/index-doc.ts` | `hooks.ts` | ✅ 正常 | 每轮 `UserPromptSubmit` 注入 ≤8 条，共享预算 |
| 管理台 | 独立 Web 控制台、Token 认证、CORS、记忆/集合/话题集/需求/文件地图/能力/分支详情/原文/设置 API | `src/webui.ts`, `src/web/app.js`, `src/web/style.css` | 同源 + WorkBuddy standalone 挂载 + `branch/*` + `settings/*` | 🛠 已修复 | LLM 设置此前是「死配置」；现注入 `llmCtx` 到 WebUI 写入路径，设置保存即时生效；新增清除 API Key UI；`hostMode=workbuddy` 隐藏 DSH 专属中枢页 |
| 管理台 | 分支详情、完整 `.jsonl` 时间线、归档兜底、分支重命名/迁移/删除 | DSH 原生面板 `src/client/panel/` | `webui.ts` `branch/*` + `transcript.ts` + `app.js` | ✅ 正常 | 支持 WorkBuddy 子代理 `.jsonl` 定位、用户/助手/工具/推理时间线；无原文时回退归档重建 |
| 配置 | 配置读取、界面更新、重启提示、API Key 脱敏 | `src/index.ts` Config | `config.ts` + WebUI 设置 | 🛠 已修复 | `llm.enabled/baseUrl/model/apiKey` 全部真实接线；`clearApiKey` UI 补齐；端口/口令/休眠变更提示重启 |
| 安全 | 工作区隔离、工具 scope 门禁、桥接 token、WebUI token、静态资源 token 防泄漏、fail-open Hook | `role-guard.ts`, `workspace.ts`, `webui.ts` | `daemon.ts`, `daemon-client.ts`, `tool-runner.ts`, `webui.ts` | ✅ 正常 | MCP→daemon 用本地随机 token；WebUI 未授权不注入真 token；Hook 错误静默 `{}` |
| 同步 | DSH ↔ WorkBuddy 记忆库只读预演/apply/备份/工作区过滤/幂等 | —（WorkBuddy 特有） | `scripts/sync-dsh-workbuddy-store.mjs` | ✅ 正常 | 只同步业务资产表，不搬宿主会话态；改前备份 |
| 构建 | DSH bundle / WorkBuddy 零依赖自包含产物 | `tsdown.config.ts`, `package-release.mjs` | `tsdown.workbuddy.config.ts`, `build-workbuddy-plugin.mjs` | ✅ 正常 | WorkBuddy 产物内置 zod，仅依赖 Node 内置模块 |
| 测试 | 17 套 DSH 冒烟 + badge + 类型基线 | `scripts/*-smoke.mjs` | `scripts/workbuddy-smoke.mjs`（17 项 End-to-End） | 🛠 已扩展 | 新增 LLM 桥接、D2/D7、history limit、wrap 门禁、status 统计断言 |

## 3. 本轮已修复差距清单

1. **外部 LLM 配置原本是死配置**：新增 `src/adapters/workbuddy/llm.ts`，把 `config.llm` 投影为共享核心期望的 `ctx.get("llm")`（`listProviders` / `listModels` / `stream`，OpenAI 兼容 `/chat/completions`）。工具执行、Hook 维护、WebUI 写入均接入同一个 live config 引用，保存设置后无需重启。
   - 受益路径：`memory_remember` 原子拆分/集合归属、`memory_recall` 与 Hook 召回 rerank、`memory_new_topicset` 索引形状生成、自动话题集形状填充、WebUI 新建记忆/话题集、维护抽取的集合归属。
   - 失败/未启用时仍静默退回规则启发式，不新增必选依赖。
2. **Hook 自动话题集违反 D2/D7**：删除自动路径里的 `setRouting`，只保留成员关系与派发归属；自动新建不再使用用户原话作 summary，改由可选 LLM `fillTopicShapeOnCreate` 填充，未启用则留空。
3. **`memory_wrap` 无激活集时误写首个话题集**：改为只允许当前显式激活集或显式 `topicSetId`，否则返回错误。
4. **`memory_history` 缺少 `limit`**：补齐工具 schema 与分发，并在冒烟中验证截断。
5. **`memory_status` 跨工作区显示活跃集、统计不全**：先校验活跃集属于当前工作区；补充 totalRequirements/episodes/signals/openQuestions/lastMaintainedSeq/suspended/llm 状态。
6. **`memory_toolize` 参数与 DSH 不对齐**：补 `doc`、`whenToUse`；正常传递核心 ctx。
7. **`hooks/hooks.json` 漏声明 `PreCompact`**：已补事件，与 handler/CLI 超时表一致。
8. **WebUI 设置无法清除已存 API Key**：增加复选框并发送 `clearApiKey:true`；设置页 D2 文案改为「自动归集与匹配（不改变当前激活集）」。
9. **快捷指令覆盖不足**：新增 4 条（`/memory-new`、`/memory-topicsets`、`/memory-scan`、`/memory-help`），安装器/构建器/冒烟/文档同步为 14 条。
10. **测试缺口**：`workbuddy-smoke.mjs` 扩为 17 项，新增 mock OpenAI 服务验证 live 配置、Bearer 头、话题集标签/摘要落库、清除 key；新增 D2/D7/wrap/history limit/status 断言。
11. **跨工作区只读泄漏**：`memory_topicsets` 按显式 `topicSetId` 查询时，共享 `src/tools/topicset-handlers.ts` 之前未校验 `workspaceKey`；已补工作区过滤（DSH 共享核心同受益），并在 `memory_status` 中对活跃集/未决问题按当前工作区收窄。

## 4. 与 DSH v1.9.0 同时核对但属于宿主的条目

以下 v1.9.0 变更针对 DSH 0.3.0-rc.2 宿主，不在 WorkBuddy 复刻，避免引入无法运行的宿主依赖：

- `ctx.tools.include` 作用域能力注册、`capability.ts` 的 Cordis 4.x Proxy 共享、`applyCapabilities` 的 preset 作用域限制。WorkBuddy 能力执行面统一由 `sm_cap_run` 处理，权限在 MCP tool-runner 内按工作区+scope 校验。
- `agents.create` / `agentPresets` / `installModelSelection` / `tools.restrict` 分支能力档位执行、`branchCapabilityProfile` 恢复。WorkBuddy 子代理由宿主原生 Agents 限制工具（`sm-reviewer` 的 `disallowedTools`），归档只记录 `capability` 字段。
- `src/services.ts` 的 `ctx.sessions` / `ctx.systemPrompt` 结构化读取、`src/panel/*` DSH 侧栏 RPC、`src/web/app.js` 中 DSH 中枢会话卡片的 `.join("")` 修复。WorkBuddy 的管理台独立挂载且隐藏 DSH 专属中枢页；对应逻辑已在 WorkBuddy 分支自有实现中检查，无该缺陷。
- DSH 0.2/0.3 双类型基线、`tsconfig.dsh03.json`、`_dsh_src` 0.3 包快照、npm 发布形态。WorkBuddy 产物为 `dist/workbuddy-plugin/` 自包含目录。

## 5. 已知限制（需用户知悉）

- WorkBuddy 不能由插件编程式派发/续跑带实时 relay 的会话；复杂任务请在主对话使用 WorkBuddy 原生 Agent 能力委派 `sm-executor` / `sm-reviewer`，归档自动进入派发台账与梗概。
- 自动归集的话题集在未配置外部模型时只有标题（无摘要/标签），这是刻意的 D7 索引卫生取舍；可在 Web 管理台编辑或启用模型补齐。
- 外部 LLM 使用非流式 chat completions；仅支持 OpenAI 兼容 `/chat/completions` 接口，不支持其他专有协议。
- WorkBuddy 管理台设置页的端口/访问口令/空闲休眠修改仍需下次守护进程重启后生效（保存时返回 `restartRequired=true` 并提示）。

## 6. 验证记录（2026-12-16 本轮实测）

- `pnpm typecheck`：exit 0（宿主 `tsconfig.json` + 客户端 `tsconfig.client.json`）。
- `pnpm build`：exit 0（DSH `lib/` 重建，`lib/client.js` wrap 343,438 bytes）。
- `pnpm build:workbuddy`：exit 0（`dist/workbuddy-plugin/`，v1.8.0，26 个核心文件校验通过）。
- `pnpm smoke:workbuddy`：exit 0，**17/17** 全绿（插件形态、MCP 17 工具、版本历史 limit、召回/隔离、话题集/状态/体检/整理、扫描/导出、统一能力、8 类 Hook 行为、Web UI API、LLM 桥、FileStore、库同步）。
- `pnpm smoke`：exit 0，DSH 17 套冒烟全绿（core/mechanism/collections/metadata/retrieval/prestep/branch/topicset×4/webui/client-sim/capability/workspace-scope/skill/model-recovery）。
- Ego Browser 实测（ego-browser 0.6.4.33 / Chromium 158，真实打开内置 daemon 的 `/supermemory/`）：
  - 话题集页加载、成员表、搜索/新建表单；激活态与话题集卡片正常；
  - 记忆页：新建记忆成功（toast「已记住」，集合计数 2），集合下钻，记忆详情与历史版本 v1/v2 展示；
  - 分支会话页：派发卡片、分支详情（模型/能力档位 read/派发历史/归档梗概）、`.jsonl` 会话原文（5/5 条，含用户/助手/工具调用与返回）展示；
  - 固化能力页：`wb-parity-check` 仅知识能力、知识面路径、执行/转化统计展示；
  - 需求页：新增需求展示，点击「标记完成」后状态 `open → closed`、按钮变「重新打开」；
  - 设置页：勾选外部 LLM、填写 Base URL/Model/API Key 保存后即时回显、API Key 「已配置」与「清除已保存的 API Key」出现；再勾选清除并关闭后变为「未配置」且复选框消失；
  - 全程 consoleProblems（error/warning、exceptionThrown、Log error）为 **0**。
  - 截图（11 张）：`docs/qa/workbuddy-parity-20261216/01-topicsets.png` … `11-requirements-toggled.png`（具体：`01-topicsets`、`02-memories`、`03-memory-created`、`04-memory-detail`、`05-branches`、`06-branch-detail`、`07-branch-transcript`、`08-settings-llm-saved`、`09-capabilities`、`10-requirements`、`11-requirements-toggled`）。
- 测试结束后已 `bridge/shutdown` 停止 QA daemon、`task.finish({keep:[]})` 关闭 Ego 浏览器空间，并清理临时数据目录与误产生的临时文件；未改动真实用户库 `~/.workbuddy/supermemory/store.json`。
