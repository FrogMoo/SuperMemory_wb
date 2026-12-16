# SuperMemory（dsh-supermemory）

DeepSeek Harness（DSH）的跨会话记忆与中枢/分支协同插件：把「结论性事实、话题集、派发归档、固化能力」持久化到存储域，让中枢与分支会话跨会话可续、可追溯、可召回。

- **包名**：`@frogmoo/dsh-supermemory`　**版本**：`1.8.0`（本轮发布；上一发布 `v1.7.1`，首个正式版 `v1.0.0`，npm 首发 `1.4.1`）　**许可**：MIT（见 [LICENSE](LICENSE)）
- **宿主要求**：DSH `>=0.2.0 <0.4.0`（同时支持 0.2.x / 0.3.x；见 `package.json` 的 `engines.dsh`）
- **产物形态**：ESM。宿主半边 `lib/supermemory.js`，浏览器半边 `lib/client.js`（DSH 侧边栏/主区面板）
- **存储**：DSH `storageDomain` 域 `supermemory`（**version 2，兼容 v1，共 19 张表**），表定义集中在 `src/schema.ts`；所有业务表按工作区隔离（`workspaceKey`，决策 D4）
- **架构与流程图**：完整分层架构、19 表存储模型与 6 张核心业务流程图见 [docs/architecture.md](docs/architecture.md)

## 1. 解决什么问题

DSH 会话默认是「一次性」的：上一次对话得出的结论、派发出去的分支任务结果、约定好的构建命令，换一个会话就丢了。SuperMemory 把这些变成**可检索、可追溯、按工作区隔离**的持久资产：

- 模型用 `memory_remember` 写结论、`memory_recall` 跨会话检索（回答"之前说过什么/做过什么"前先检索）；
- 中枢用 `memory_dispatch` 把任务异步派发到分支会话（支持用途指纹自动复用或并行组派发），完成后结果经 relay 自动回送；
- 分支不直接问用户——`memory_raise_question` 上交中枢，由中枢 `memory_questions` 汇总后一次提问；
- 重复出现的**任务**只产生待接受的知识提案；接受后才创建「单一能力」——知识面 `<仓库>/.dsh/capabilities/<name>.md`（何时用/决策/坑/验证）+ 执行面 `sm_cap_<name>`（固定入口，默认预演、写操作 `confirm=true`），R52 起知识面不进入宿主 `available_skills`，中枢/分支会话只注入精简索引，正文用 `sm_cap_doc` 按需读取；
- **职责边界（R55 / R60）**：中枢 = 判断与派发——可用 `sm_cap_doc` **只读**检查能力知识面、默认放行 `session_*` 只读会话历史工具，但**不能执行** `sm_cap_*`（运行时返回 `HUB_CAPABILITY_EXEC_DENIED`，工具面也不可见）；执行必须 `memory_dispatch` 派发到分支，分支 = 执行者；普通会话调用 `sm_cap_doc` 会被明确拒绝；
- 记忆带版本（同 key 就地更新升版、旧版本归档），结论的演变过程可溯源。

## 2. 功能特性

| 领域 | 能力 |
|---|---|
| 记忆与检索 | 结论性事实记忆（标题 + 标签 + 正文三层结构）；`memory_recall` 两级检索（L0 噪声清洗 + CJK bigram 词法 + BM25/加权评分 + 集合重排不扩张 + 可选 LLM 精排，R63）；工作区隔离；版本控制（`memories.version` + `memory_versions` 全量历史快照 + `memory_history` 溯源） |
| 记忆集合 + 条目 | 两级模型：集合（标题/标签/梗概）→ 条目；归属按标题/标签/正文相似度分档（高/中复用、低新建，通用词零权重），有模型时由模型判定；工具、面板、管理台、维护循环统一写入策略 |
| 话题集与注入治理 | 话题集分组（标题/梗概/标签/分支成员/默认模型）；v1.7.0（D1–D7）落地统一候选规划 `topicset-plan` 与每轮唯一缓存 `topicset-turn`，默认 `candidate-gated`：自动路径永不写 `activeTopicSetId`，显式 `@` / `/memory switch` / `memory_topicsets activate` 激活（面板不再提供激活入口），连续低相关漂移挂起，提供只读体检 `/memory doctor` |
| 中枢/分支协同 | `memory_dispatch` 异步派发（单发/并行组 + R63 用途指纹与健康门控自动复用，无次数上限）；分支问题上交 + 中枢统一提问；`memory_resume` 续跑中断任务（面板支持失败诊断、忽略失败与换模型续跑）；relay 按派发记录的 `hubSessionId` 回送；重启对账与分支恢复 |
| 会话命名与模型解析 | R59 会话命名独立服务（`src/session-title/`）：`session_titles` 状态机 + 唯一宿主写入口 + 延迟防重入 + 80 UTF-8 字节预算 + 面板重命名/恢复/修复；R61/R62 统一模型解析六档优先级与持久化，杜绝无模型裸会话，支持按路由读取思考强度（`reasoningEffort`） |
| 过程内再召回 | pre-step 注入卡片与过程内补充卡共享预算池（整条裁剪 + 句界省略 + 去重，R47），避免模型长链路"失忆" |
| 统一能力 | 一条记录、两个面：知识面 `.dsh/capabilities/<name>.md`（自动维护只刷新事实块，人工散文保留）+ 执行面 `sm_cap_<name>`（默认预演，`writeConfirm` 需 `confirm=true`）；中枢/分支注入 ≤8 条 `[supermemory-相关能力]` 索引卡，正文用 `sm_cap_doc` 加载；内置 `git-sync` 能力；中枢只读、分支执行（R55） |
| 可视化管理 | DSH 内 6 页签主面板（中枢会话 / 话题集 / 分支会话（含分支详情：失败诊断、忽略失败、换模型续跑、未决提问） / 记忆两级下钻 / 固化能力 / 设置：默认模型 + 动态中枢权限目录）+ 独立 Web 管理台（`/memory ui`，带令牌链接） |
| 维护循环 | 回合末自动抽取事实与需求、任务提案与能力事实块刷新、记忆整理（哈希守卫 + 默认 preview）、标题补正 |

### 2.1 模型可见工具（`src/tools.ts` + `src/tools/*`，共 15 个）

`memory_remember`（写入，同 key 升版）· `memory_recall`（两级检索，输出版本号与相关话题集）· `memory_history`（版本溯源）· `memory_topicsets` / `memory_new_topicset` / `memory_set_model`（话题集管理、显式激活/取消与模型设置）· `memory_dispatch` / `memory_resume`（派发、用途复用与中断续跑）· `memory_raise_question` / `memory_questions`（分支问题上交与中枢汇总）· `memory_scan`（文件地图）· `memory_export`（导出 Markdown）· `memory_ui`（管理台链接）· `memory_toolize`（能力维护）· `sm_cap_doc`（按需读取能力知识面正文；中枢/分支可用，中枢只读；普通会话明确拒绝）。

### 2.2 `/memory` 命令族（`src/commands.ts`，共 17 个子命令）

`/memory` 带子命令，每个子命令也可直接输 `/memory-<名>`：`ui`（管理台）· `status`（状态总览）· `topicsets` · `switch`（显式激活/取消 `off`）· `new` · `doctor`（只读话题集体检）· `model`（话题集/分支模型与思考强度）· `tools`（固化能力管理）· `reqs`（未完成需求）· `resume`（续跑）· `wrap`（话题集梗概）· `scan` · `export` · `titles`（标题补正）· `merge`（话题集合并治理）· `organize`（记忆集合整理）· `help`。

### 2.3 上下文注入卡标题（R56 / R57）

每张注入到模型上下文的卡片有**两层**可见名字，都来自同一条注册项 `src/injection-titles.ts`（渲染处禁止手写名字）：

1. **卡片标题**（GUI 折叠行「上下文注入 **<label>**」的 label）：注入消息的 `source.kind` = `injectionLabel(kind)`，由 `injectionSource(kind, form?)` 统一构造（`src/source.ts`）。
2. **内容首行标题**：`[<label>]` = `injectionTitle(kind)`。

| 卡 | 卡片标题（label / source.kind） | 内容首行 | 何时出现 |
|---|---|---|---|
| 相关话题 | `supermemory-相关话题` | `[supermemory-相关话题]` | 激活/命中话题集时的上下文卡 |
| 相关话题候选 | `supermemory-相关话题候选` | `[supermemory-相关话题候选]` | 关键词命中但**不切换**的提示卡（相关话题族子卡） |
| 相关记忆 | `supermemory-相关记忆` | `[supermemory-相关记忆]` | 每个请求开头的召回卡 |
| 相关记忆补充 | `supermemory-相关记忆补充` | `[supermemory-相关记忆补充]` | 同一请求内后来发现的相关记忆 |
| 相关分支会话 | `supermemory-相关分支会话` | `[supermemory-相关分支会话]` | 中枢的关联分支 + 命中话题集的分支清单 |
| 相关能力 | `supermemory-相关能力` | `[supermemory-相关能力]` | 中枢/分支会话的固化能力精简索引 |
| 中枢角色提示 | `supermemory-hub-role`¹ | `[supermemory-hub-role]` | 中枢会话的角色提示（功能性卡） |
| 插件提示 | `supermemory-plugin-prompt`¹ | `[supermemory-plugin-prompt]` | 记忆使用约定（功能性卡） |
| 中断公告 | `supermemory-notice`¹ | `[supermemory-notice]` | 重启后发现被中断任务（功能性卡） |

¹ 这三项是 systemPrompt / relay 卡，不出现在宿主的「上下文注入 <label>」折叠行，注册表仍统一持有它们的名字。

**命名约定**：相关内容类用 `supermemory-相关<主题>`；功能性卡用 `supermemory-<功能>`（小写 kebab）。**例外**：`[supermemory-relay <id>]` / `[supermemory-group-relay <id>]` / `[supermemory-dispatch <id>]` / `[supermemory-resume <id>]` / `[supermemory-questions]` / `[supermemory-panel-reply]` / `[supermemory-topic-set]` 是会话间传输消息头，不属于注入卡。

## 3. 目录结构

```text
.
├── src/                        # 插件源码（宿主半边 + 浏览器半边）
│   ├── index.ts                # 插件入口：Config schema、各子系统装配与启动恢复链
│   ├── schema.ts               # 存储域 v2（兼容 v1）全部 19 张表定义（zod）
│   ├── store.ts                # 存储域打开 + 类型化表访问器 + 工作区键解析（D4）
│   ├── tools.ts + tools/       # 15 个模型可见工具门面与子域实现（memory/topicset/collab/capability）
│   ├── commands.ts             # /memory 命令族（17 个子命令）
│   ├── panel.ts + panel/       # 宿主面板远程服务门面与子域（types/descriptors/memories/settings/capabilities/sessions）
│   ├── webui.ts                # 独立 Web 管理台（HTTP 载体 + JSON API + 静态资源）
│   ├── role-guard.ts / hub-policy.ts / hub-role-text.ts
│   │                           # 中枢/分支运行时守卫（R55/R60）、中枢工具白名单、中枢角色提示
│   ├── recall.ts / retrieval.ts / rerank-model.ts / clip.ts
│   │                           # 两级检索（L0/CJK bigram/BM25/LLM 精排）与共享预算裁剪
│   ├── memory-collections.ts / memory-versions.ts / memory-organize.ts / memory-split.ts
│   │                           # 记忆集合归属、版本化读写、整理引擎、原子拆分
│   ├── topicsets.ts / topicset-plan.ts / topicset-turn.ts / topicset-actions.ts /
│   │   topicset-doctor.ts / topicset-match.ts / topicset-merge.ts / topic-shape.ts / route.ts
│   │                           # 话题集 CRUD、D1–D7 统一候选规划与每轮缓存、路由、只读体检、合并治理
│   ├── dispatch.ts / branch-purpose.ts / branch-handoff.ts / observe.ts / resume.ts / reconcile.ts /
│   │   group.ts / questions.ts / relay-text.ts / round-end.ts
│   │                           # 派发、R63 用途复用与交接摘要、观测结算、续跑、重启对账、并行组、分支提问与回传
│   ├── prestep.ts / inrequest.ts / injection-titles.ts / source.ts / activity.ts
│   │                           # 过程内再召回、统一注入卡标题注册表、卡片预算
│   ├── capability.ts + capability/ / skill-forge.ts + skill-forge/ /
│   │   toolize.ts / builtin-capabilities.ts / capabilities.ts
│   │                           # 统一能力双面、知识面读写与检测、提案、内置能力、分支能力档位
│   ├── session-title/          # R59 会话命名独立服务（状态机/延迟写/迁移/对账/展示回落）
│   ├── model.ts / model-resolve.ts / hub-model-repair.ts
│   │                           # 模型与思考强度管理、六档统一解析与持久化、活跃中枢模型修复
│   ├── hub-sessions.ts / hub-branches.ts / branch-meta.ts / branch-restore.ts
│   │                           # 中枢/分支枚举、标签投影与重启恢复
│   ├── maintenance.ts / extract.ts / requirements.ts / filemap.ts / export.ts / llm-json.ts
│   ├── client/                 # 浏览器半边：panel-page.tsx + panel/*（主面板，含 branch-detail 分支详情）、remote.ts、
│   │                           #   index.ts、locales.ts、new-session.tsx、open-dispatch.ts、
│   │                           #   session-badge.tsx、chat-card.tsx、icon.tsx
│   └── web/                    # 管理台静态资源：app.js、style.css、index.html
├── docs/
│   ├── architecture.md         # 最新项目架构与 6 张核心流程图（v1.8.0）
│   ├── session-title.md        # R59 会话命名独立化设计与验收矩阵
│   ├── topicset-injection-governance-decision.md  # 话题集注入治理 D1–D7 决策文档
│   ├── topicset-release-readiness.md              # 话题集治理发布就绪与复验记录
│   ├── memory-quality-retrieval-branch-lifecycle-plan.md / *-discussion.md
│   │                           # R63 记忆检索去偏与分支用途复用方案
│   ├── git-sync.md             # git 同步/提交/推送流程（双远程、凭据、安全约束与退出码）
│   ├── release.md              # 发布流程（source-only：只保留 GitHub 自动生成的源码归档）
│   ├── notes/                  # 专题设计/复盘笔记（4 篇）
│   └── archive/                # 历史开发日志归档（DEV-NOTES-R1-R58.md）
├── scripts/
│   ├── *-smoke.mjs             # 17 套主冒烟 + badge-smoke.mjs（memory-organize 检查并入 core）
│   ├── git-sync-push.sh / .mjs # git 双远程同步入口
│   ├── install-into-dsh.mjs    # 安装为 DSH profile bundle
│   ├── package-release.mjs / github-api-release.mjs / wrap-client.mjs / dev-load.sh
│   └── __fixtures__/           # 冒烟 fixtures
├── lib/                        # 构建产物（已跟踪）：宿主 supermemory.js + 客户端 client.js + chunks
├── _dsh_src/                   # 宿主依赖包快照（供 tsconfig paths 离线解析）
├── DEV-NOTES.md                # 近期开发与发布记录（R59 起；R1–R58 见 docs/archive/）
├── CHANGELOG.md / INSTALL.md / LICENSE
├── .supermemory-export.md      # `/memory export` 导出格式样例
├── cordis.patch.yml            # bundle patch
├── tsdown.config.ts / tsdown.client.config.ts / tsconfig.json / tsconfig.client.json
└── package.json / pnpm-lock.yaml / pnpm-workspace.yaml
```

## 4. 开发与构建

环境：Node 22+（产物 target `node22`）、pnpm；运行 `pnpm smoke` / `smoke:webui` 需保证 `npm` 在 `PATH` 中（用于 `npm pack --dry-run --json` 校验发布包静态资源）；运行侧需要 DSH `>=0.2.0 <0.4.0`（0.2.x / 0.3.x）。

```bash
pnpm install        # 安装依赖
pnpm typecheck      # tsc 双配置：宿主（tsconfig.json）+ 客户端（tsconfig.client.json），目标 0 错
pnpm build          # tsdown 宿主 + tsdown 客户端 + wrap-client（产物落 lib/）
pnpm smoke          # 17 套主冒烟一次跑完（见下）
pnpm smoke:badge    # 侧栏徽标状态机与缓存失效冒烟（7 组）
```

冒烟均可单独跑（见 `package.json` 的 `smoke:*` 脚本或 `node scripts/<名>-smoke.mjs`）：

| 套件 | 覆盖 |
|---|---|
| `core` | 宿主纯逻辑：导出隔离、检索阈值、记忆集合/整理/拆分、中枢白名单、R44 面板结构、R47 预算裁剪、R58 发布契约 |
| `mechanism` | 过程内召回、R56/R57 注入卡标题注册表、R59 会话命名、R60 会话只读族、R62 模型解析、面板 wire 契约、续跑与话题集合并 |
| `memory-collections` / `memory-metadata` / `memory-retrieval` / `memory-prestep` | R63 记忆集合去偏、元数据归一化、L0/CJK bigram/BM25/LLM 精排、pre-step 共享预算注入 |
| `branch-reuse` | R63 分支用途指纹、高连续性自动复用、健康/能力/封存门禁、并行组独占与交接摘要 |
| `topicset-plan` / `topicset-dispatch` / `topicset-doctor` / `topicset-integration` | v1.7.0 话题集注入治理 D1–D7：统一规划、`@` 显式解析、派发归属、只读体检与端到端联调 |
| `webui` | 独立 Web 管理台：认证、路由、记忆/需求/话题集 CRUD、能力执行 |
| `client-sim` | 对**构建产物**跑客户端 `apply()`，校验每个 slot 注册成功 |
| `capability` | 统一能力：迁移/注册、知识面事实块、`sm_cap_*` 执行与 R55 中枢只读边界、统计转化率、内置播种 |
| `workspace-scope` | 工作区隔离：话题集/分支/能力按工作区过滤与门禁 |
| `skill` | 知识面草稿/落盘/frontmatter/幂等升版/人工编辑保护/启停 |
| `model-recovery` | R61 思考强度与模型错误分类/裁决恢复 |
| `badge`（`pnpm smoke:badge`） | 侧栏会话徽标三态证据、标脏失效与有界重试 |

## 5. 在 DSH 中安装与重载

### 5.1 用户安装（DSH 插件面板 / 本地包，推荐）

- **DSH 插件面板（推荐，安装 main 最新源码）**：在「插件 → 安装插件」填 Git 仓库地址
  `https://github.com/FrogMoo/SuperMemory`。DSH 安装器接受 `kind=git`，会 clone 默认分支并安装；
  **不要填**裸 `FrogMoo/SuperMemory`（会被当成 npm 包名）、Release 页面 URL 或 `.zip` 资产。
- **npm 包（scoped 名自 1.4.0 起；npm 首发 1.4.1）**：面板里填包名 `@frogmoo/dsh-supermemory`（或带版本
  `@frogmoo/dsh-supermemory@^1.8.0`，npm 当前最新发布）。只有以 **registry 来源**安装时，插件页的「版本 → 重新检查 /
  可更新到 x」才会出现；Git / 本地目录 / tgz 来源在 DSH 0.2.2 里没有版本检查入口（详见 INSTALL.md）。
  注意：**npm 包名 `@frogmoo/dsh-supermemory` 与 GitHub 仓库名 `FrogMoo/SuperMemory` 是两回事**，
  面板按前者查 registry、按后者走 git。
- **本地安装包（本机/离线/内网）**：在克隆的仓库里执行 `pnpm install && pnpm build && pnpm package-release`，
  然后在插件面板填本地 `.tgz` 绝对路径（例如 `F:\10-SuperMemory\release\dsh-supermemory.tgz`）；
  或解压 `release/dsh-supermemory-<版本>.zip` 后执行 `node scripts/install-into-dsh.mjs`。
  这些本地包内置 `lib/` 与生产依赖 `node_modules/`，安装无需外网。
- **GitHub Release 只提供源码归档**：`Source code (zip)` / `Source code (tar.gz)` 由 GitHub
  按 tag 自动生成，**不是可安装的插件包**（不含生产依赖，需自行构建）。仓库自建的
  `dsh-supermemory*.zip/tgz` 不再随 Release 发布；旧版（≤ v1.3.5）资产仍保留，
  但旧版安装文档里的稳定 tgz 直链已退场，不要再用它作为安装入口。

完整规则、升级与卸载见 [INSTALL.md](INSTALL.md)；发布流程见 [docs/release.md](docs/release.md)。

### 5.2 开发期安装（源码工作区）

```bash
pnpm install:dsh        # 等价于 node scripts/install-into-dsh.mjs
```

该脚本把插件安装为 DSH desktop profile 的**官方 bundle 形态**：profile `package.json` 增加 `"@frogmoo/dsh-supermemory": "link:<本工作区>"` 依赖、`dsh.profile.bundles` 追加同名激活项、清理 `cordis.patch.yml` 里指向本插件入口的路径行 insert（防止重复注册）、`pnpm install` 建立符号链接——此后**本工作区成为 HMR 监视根**，改源码 → tsdown 重建 → 热替换。

重载的两种方式：

- 常规：插件页（`plugin_manager`）禁用 → 启用；
- 开发期：`scripts/dev-load.sh` 武装带时间戳的 `lib/dev-<stamp>.js`——ESM 按 URL 缓存，同 URL 重建不生效，必须换 URL 或让基础包入口重新导入。

## 6. WorkBuddy 桌面端支持（`v5.7.7` / `v5.13.1` 实测通过）

本仓库在同一套核心领域引擎（记忆、R63 两级检索、话题集治理 D1–D7、统一能力与独立 Web 管理台）之上，提供**零 `node_modules` 自包含 WorkBuddy 插件产物**（`dist/workbuddy-plugin/`），并与 DSH 插件完全隔离、零回归。

- **架构形态**：单主本地守护进程（Local Daemon，单端口同时承载 `/bridge/*` 与独立 Web 管理台 `/supermemory/*`）+ `.codebuddy-plugin/plugin.json` 内联 stdio `mcpServers` + fail-open Hook CLI（`lib/hook-cli.js`）+ 独立 19 表 zod v2 存储（默认 `~/.workbuddy/supermemory/store.json`，可通过 `SUPERMEMORY_STORE_PATH` 覆写）。
- **核心能力清单**：
  - **17 个 MCP 工具**：`memory_remember` · `memory_recall` · `memory_history` · `memory_topicsets` · `memory_new_topicset` · `memory_scan` · `memory_export` · `memory_ui` · `memory_status` · `memory_doctor` · `memory_organize` · `memory_merge` · `memory_reqs` · `memory_wrap` · `memory_toolize` · `sm_cap_doc` · `sm_cap_run`；
  - **8 个生命周期 Hooks**（`hooks/hooks.json`）：`SessionStart`（记忆约定）· `UserPromptSubmit`（R63 首轮召回 + D1–D7 话题集规划 + `[supermemory-相关分支会话]` + `[supermemory-相关能力]` 索引卡 + `/memory-ui` 回车自动弹浏览器）· `PostToolUse`（过程内再召回 + 去重 + 任务工具序列采样）· `PreToolUse`（可选中枢只读护栏，默认 `guard.hubReadonly=false`）· `SubagentStop`（子代理结果、交接摘要与 `.jsonl` 原文路径自动归档 + 话题集自动归集）· `Stop` / `SessionEnd` / `PreCompact`（增量 JSONL 后台事实/需求抽取 + 话题集自动新建/复用 + R50 重复任务信号与自动提案）；
  - **D2/D7 对齐**：自动归集/复用只写成员关系与派发归属，**永不改写 `routing.activeTopicSetId`**；自动新建的话题集不把用户原话写入 `summary`（配置外部模型时自动生成索引，否则保持空摘要）；
  - **14 个快捷指令**（安装到 `~/.workbuddy/commands/`，避免插件长前缀）：`/memory-ui` · `/memory-status` · `/memory-topicsets` · `/memory-switch` · `/memory-new` · `/memory-doctor` · `/memory-merge` · `/memory-organize` · `/memory-reqs` · `/memory-wrap` · `/memory-scan` · `/memory-export` · `/memory-tools` · `/memory-help`；
  - **2 个原生子代理**（`agents/`）：`sm-executor`（执行）与 `sm-reviewer`（只读审阅/调研）；
  - **统一能力知识面**：落盘 `<仓库>/.workbuddy/capabilities/<name>.md`，`sm_cap_run` 默认预演、写操作须显式 `confirm=true`；
  - **可选外部轻量模型（OpenAI 兼容）**：Web 管理台「设置」保存后即时生效，接入共享核心的集合归属判定、原子记忆拆分、话题集索引生成与可选检索精排；未启用时所有路径退回纯规则启发式。

```bash
pnpm build:workbuddy          # 构建并组装 dist/workbuddy-plugin/（零 node_modules）
pnpm smoke:workbuddy          # 运行 17 项 WorkBuddy 端到端冒烟
pnpm install:workbuddy        # 一键安装/升级到本机 WorkBuddy 桌面端（--uninstall 可卸载）
pnpm sync:workbuddy-store     # DSH <-> WorkBuddy 记忆库同步预演（加 --apply 写入，--reverse 反向）
```

详细安装、可选配置（`~/.workbuddy/supermemory/config.json`）与数据迁移说明见 [INSTALL.md](INSTALL.md)；与 DSH 版的全量功能核对矩阵及宿主差异说明见 [docs/workbuddy-dsh-parity.md](docs/workbuddy-dsh-parity.md)。

## 7. Git 同步流程概要

仓库配了**双远程推送**（详见 [docs/git-sync.md](docs/git-sync.md)）：

- `origin` 的 **fetch URL 只有内网 Gitee 镜像**（地址只写在 `docs/git-sync.md` 与本机 git 配置里，不写进公开文档）——pull / rebase / 跟踪分支只走它；
- `origin` 的 **push URL 两项**：① GitHub（`https://github.com/FrogMoo/SuperMemory.git`，**排首位**）② 上述 Gitee——`git push origin main` 一条命令推两个仓库；
- 独立远程 `github` 用于单推 GitHub；默认分支 `main`。

日常同步用一键入口（**先看计划再执行**）：

```bash
pnpm git:sync --dry-run   # 只 fetch + 比对 + 打印计划，不写任何 ref
pnpm git:sync             # 工作区检查 → fetch → rebase（behind>0 时）→ push → ls-remote 核对
```

约定：

- **提交前闸门**：`pnpm typecheck` + `pnpm build` + `pnpm smoke` + `pnpm smoke:badge` 全绿后才提交；
- **提交信息**：中文写进临时文件，`git commit -F <文件>`（不用 `-m` 传长消息）；
- **凭据**：走仓库本地 Git Credential Manager（Windows 凭据存储），脚本不读写 `~/.git-credentials`；
- **安全约束**：工作区脏拒绝执行（不 stash 不自动提交）、rebase 冲突自动 abort、push 失败原样退出不重试、**绝不 force push**。

## 8. 文档索引

- **架构与设计**：
  - [docs/architecture.md](docs/architecture.md) —— v1.8.0 总体分层架构、19 表存储模型、子域目录说明与 6 张核心流程图；
  - [docs/topicset-injection-governance-decision.md](docs/topicset-injection-governance-decision.md) / [docs/topicset-release-readiness.md](docs/topicset-release-readiness.md) —— 话题集注入治理 D1–D7 决策与发布复验；
  - [docs/session-title.md](docs/session-title.md) —— R59 会话命名独立化设计与验收矩阵；
  - [docs/memory-quality-retrieval-branch-lifecycle-plan.md](docs/memory-quality-retrieval-branch-lifecycle-plan.md) / [discussion](docs/memory-quality-retrieval-branch-lifecycle-discussion.md) —— R63 记忆检索去偏与分支用途复用方案；
- **运维与发布**：
  - [INSTALL.md](INSTALL.md) —— 用户安装、升级与卸载指南；
  - [docs/release.md](docs/release.md) —— 发布流程（source-only Release、附注 tag、双推、源码归档校验）；
  - [docs/git-sync.md](docs/git-sync.md) —— git 同步/提交/推送全流程与凭据/安全约定；
- **专题笔记与开发记录**：
  - [DEV-NOTES.md](DEV-NOTES.md) —— 近期开发与发布记录（R59 起）；历史轮次 R1–R58 归档见 [docs/archive/DEV-NOTES-R1-R58.md](docs/archive/DEV-NOTES-R1-R58.md)；
  - [docs/notes/](docs/notes/) —— 分支会话持久化、能力维护、工作区隔离与记忆整理 4 篇专题复盘；
  - [CHANGELOG.md](CHANGELOG.md) —— 版本变更日志。
