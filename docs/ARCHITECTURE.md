# 当前架构与插件化演进

设计方向包括统一信息基础、插件独立业务模型、可替换的基础能力与工作台布局、受控的跨插件命令调用及工作流命令注册，详见[技术设计](architecture/技术设计.md)。长期目标见[信息整理与插件边界](architecture/decisions/信息整理与插件边界.md)，实现状态以各端代码为准。

[工作区与同步边界](architecture/decisions/工作区与同步边界.md)记录多工作区、分类同步、授权共享、托管工作流和模块化自部署的设计方向。现有服务端仍按账号存储单份快照。

开放核心、可选商业模块与创作者市场的拟议边界见[技术设计 P27–P29](architecture/技术设计.md)。

新版目标见[三端界面与插件渲染](architecture/decisions/三端界面与插件渲染.md)，桌面保留 Electron，Android 保留 WebView，系统能力可局部原生化。现有客户端尚未统一迁移。

[数据库选型与三端同步](architecture/decisions/数据库选型与三端同步.md)记录目标方案，当前各端存储尚未迁移。附件独立存储、可选 FastAPI 处理服务与网页双模式见[技术设计](architecture/技术设计.md)。

模型选择、记忆权限、Skill 和主动建议的目标边界见[技术设计 P37–P41](architecture/技术设计.md)。

新版目标见[架构图](architecture/技术设计.md#目标架构图)与[代码复用清单](architecture/decisions/新版重构与代码复用.md)。

已确认[同类插件共存与故障恢复](architecture/技术设计.md#同类插件共存与故障恢复)和[命令风险与恢复](architecture/技术设计.md#命令风险与恢复)作为设计约束，尚待实现验证。

## 代码归属

[分层与并行协作](development/现行流程/仓库设计与终端开发.md#分层与并行协作)按能力划分责任，描述各组可独立验证的交付物。

- 共用纯函数在 `shared/packages/core/`，课程、助手与提醒的共享规则在[业务目录](../shared/packages/features/README.md)。后者不反向导入客户端。
- 桌面按业务拆分至 `apps/desktop/src/features/`，应用外壳在 `src/shell/`，工作区格式与事务在 `src/workspace/`，系统能力仍由桌面主进程处理。
- 手机端 `src/` 保留移动交互与桥接，资源准备阶段复用桌面渲染器与工作区格式。Harness 课程插件直接使用共用课次计算，CSV 解析仍借用演示站表单模块。


目标目录、Harness 基座与插件的职责及终端优先开发方式见[仓库设计与终端开发](development/现行流程/仓库设计与终端开发.md)。

## 技术栈

下表记录当前仓库中各版本的实现。参赛 Demo 是整体体验参考，Windows 桌面是现行开发主线。正式 Web/PWA 和参赛 Demo 是两套独立实现。

| 版本 | 界面与运行时 | 业务数据 | 源码与说明 |
| --- | --- | --- | --- |
| Windows 桌面 | Electron，主进程使用 Node.js，渲染层使用原生 HTML、CSS 和 JavaScript ES Modules。通过 preload 和 IPC 调用文件、教务导入与系统提醒等能力。 | 主进程维护版本化 workspace.json，使用原子替换。渲染层 localStorage 用于兼容。 | [桌面技术框架](../apps/desktop/README.md#技术框架) |
| 正式 Web/PWA | React 19、TypeScript、Vite、Tailwind CSS，Zustand 管界面状态，PWA 由 service worker 支持。 | IndexedDB，通过 Dexie 和共享 data 仓储访问。 | [Web 说明](../apps/web/README.md) · [Web 依赖](../apps/web/package.json) |
| 参赛工作台 Demo | 静态 HTML、CSS 和 JavaScript，由 Node.js 脚本构建。本机模型路径按需用 Web Worker 和 Transformers.js 运行固定版本的 Qwen3-0.6B ONNX 模型，依赖设备的 WebGPU 支持。 | 浏览器 localStorage 保存演示工作区，JSON 用于备份。 | [参赛站点说明](../apps/demo/README.md) |
| Android Beta | Java Activity 加系统 WebView。构建复用桌面白名单内的渲染资源和业务模块，用原生桥提供存储等系统能力。 | 应用私有目录中的 workspace.json 由 Android AtomicFile 保存。 | [Android 说明](../apps/mobile/README.md) |

共享工作区通过 pnpm 管理，由 TypeScript 编写的 core、data、ui、platform 包提供模型、仓储和公共能力。端之间按已有边界复用代码，实际共享范围见下方「已有模型的职责」。Node、pnpm 和依赖版本以仓库[根配置](../package.json)、[Web 配置](../apps/web/package.json)和[锁文件](../pnpm-lock.yaml)为准。

现有账号与工作区版本检查见[服务端架构与迁移](development/现行流程/服务端架构与迁移.md)。正式三端统一同步尚待验证，自选网盘、iCloud 同步及社区服务仍属后续方案。插件、命令和三端共享的拟议边界见[技术设计评审稿](architecture/技术设计.md)。参赛 Demo 的现有本机模型与规划中的会员官方语义模型是两项独立能力。iOS 风交互描述的是体验方向。

2026-11-17（当前concept网页）：对象type字段可为内置类型键或用户自定义分类字符串，分类建议由现有对象推导；未知分类保留、使用默认外观，无单独分类数据库或业务副本。静态外壳升级20261117-2缓存新增排版CSS，业务备份version1兼容不变。接口边界见[概念页契约](development/参赛概念页独立功能契约.md)。

2026-11-17（仅当前concept网页）：同一业务快照同步写入localStorage `jeeweave.concept.workspace.v1`，加载时复用备份校验再调用原restoreBusiness；featureState仅作为本机可选设置保存，业务JSON备份仍兼容version1。写入由提交事件后的microtask、异步toast及pagehide覆盖，快照签名去重；损坏存档阻止覆盖，写失败显式提示，跨页storage事件阻止旧页面自动覆盖。相对scope的manifest/service worker只缓存当前静态外壳，业务数据不进Cache Storage、不上传。UI独立收件箱仍读原state.inbox，项目标签仍用chips，无业务副本。

2026-11-16（仅静态概念Demo）：多课表成为各自持有课程/学期/作息/调整的记录，活动表访问器兼容旧页面读写；项目栏目按配置引用原记录或保存项目内清单/文字，日历侧栏读取同一份事项。备份兼容旧单表并优先恢复多表字段。详细提供者、提交点与失败守卫见[概念页契约](development/参赛概念页独立功能契约.md)。不改变桌面主线架构或原生客户端。

2026-11-02 修复：新增loom-render只读today服务并建立今天专用DOM，不改业务模型。原今天section仍是功能宿主，旧列表隐藏，原提醒和编辑/其它事项弹层保留；专用呈现离开时移除。完成仍由原today处理器提交，design-experience仅增加经纬可见撤销落点。renderer按已提交事件重读，离开停止定时器/观察器/帧；CSS骨架作用域隔离。Ctrl+K保留原查找，Ctrl+P为经纬页面导航。

2026-11-02 骨架第1期：skeleton-runtime通过普通页/动态提醒enter挂钩搬移当前原节点，注释锚点恢复精确DOM顺序；不替换host.navigate、页面实例或存储。loom-nav消费modules开关与host.inventory注册状态形成目录，再经原navigate/assistant.open执行。Ctrl+K由经纬页面面板接管，资料搜索搬移原面板并复用原服务；search.open可接收可见触发节点用于焦点返回。所有新增监听仍归workspace生命周期，无新增异步业务资源。

2026-11-02 新增skeleton.mjs / skeleton-ui.mjs / skeleton-runtime.mjs / loom-shell.css，位于桌面表现层。第0期仅提供工作台与经纬底盘预览切换，原业务节点保持原位；样式以loom骨架属性隔离，旧布局仍由desktop-design负责。新偏好复用workspace既有extensions槽，无新业务服务或格式升级。Android显式不创建骨架运行时；真实经纬页面与节点搬移待第1期。

2026-10-31 桌面表现层增加 desktop-design.mjs / desktop-design.css：只管理布局、悬浮导航位置与粒子，使用workspace偏好接口；导航节点、页面、编辑器和各插件命令保持原归属。layout.mjs负责无DOM的布局规范和坐标约束，preferences.layout随现有工作区保存；配色继续由appearance.mjs独立负责。仅接入电脑端，手机尚未移植这些表现层资源。



更新：2026-10-30。本文将**实际运行架构**和**设计目标**分开。Windows当前发布版本为0.4.0；Android最新移植仍为本地预览，现有APK未更新。当前验证范围见[交接说明](HANDOVER.md)，更早架构从Git历史追溯。

## 底层职责与产品方向

业务能力的归属、底座职责和跨插件验收依据[项目总纲](product/整体设计/项目总纲.md)；本节记录相应的运行机制与实现边界。

产品以对象与事情保留背景和目标，课程与学习是首先落地的场景。宿主负责连接能力，业务规则由各插件提供；课程表不承担其他功能的总入口或所有数据的父容器。

| 部分 | 职责 |
| --- | --- |
| 宿主与插件运行时 | 依赖、版本、公共服务/命令、事件、导航、启停与资源清理 |
| 数据与引用机制 | 稳定身份、原记录、持久化、兼容与恢复；按已支持的用例提交关联写入 |
| 业务插件 | 各自管理课程、事项、笔记、提醒等规则，通过公共接口互通 |
| 聚合视图 | 今天、日历与对象视图从提供者读取原内容，保留来源与唯一完成状态 |
| 平台适配 | 对接各端的文件、窗口、输入、系统通知与权限边界 |

AI助手也是可选插件，通过公共命令生成草稿并确认执行，不另设一套业务存储。业务可独立使用，关联按需建立。现有内置插件宿主已落地；任意跨插件事务、完整多对象关系、跨端统一数据与第三方安全隔离仍未全部实现。愿景不要求现在统一技术栈或重写现有存储。

## 目前真实运行的部分

| 层 | Desktop 当前实现 | Web 当前实现 |
| --- | --- | --- |
| 界面 | Electron 加载 HTML/CSS/ES Modules | React/Vite/PWA |
| 业务 | 课表、今天、统一事项、对象 Beta、派生日历、公开网页整理；本地新增笔记 | 课程、计划、待办及自己的界面 |
| 存储 | 主进程版本化 workspace.json，原子替换；localStorage 为缓存兼容 | data 仓储与 Dexie，经服务读取 |
| 时间规则 | 复用 core 的上海日期/教学周模块，桌面 planning/calendar 纯规则 | core Block/Occurrence 与 data 展开 |
| 平台能力 | preload 受限 IPC、教务视图、文件和窗口 | shared platform 当前 Web 实现 |

两端目前各自保存业务数据，不能互相恢复备份；Desktop 尚未统一迁入 React/Dexie。技术栈、IPC、图标、标题栏和验证入口以 [Desktop README](../apps/desktop/README.md)、[Web README](../apps/web/README.md)为准。

## Desktop 助手边界（2026-10-29）

文本默认DeepSeek V4.1 Flash-1017（API名deepseek-flash），当前输入+精选相关字段正常一次生成最多8步可编辑草稿；格式校验失败最多额外一次纠正，单次操作共用60秒时限、汇总用量，推测以assumptions展示；不上传完整工作区。API配置仍在主进程Windows加密。确认后由本地草稿执行器调用host注册的公共命令和原服务；新记录引用仅从实际成功结果解析，不编造已有ID。保留已完成项，失败后只续做剩余步骤；跨插件整批不保证原子性，执行进度目前只在面板内保存，不是持久工作流引擎。没有配置或请求失败保留本地笔记草稿并明示，不能当成模型成功。

## Desktop 输入功能的独立插件（2026-10-29）

全局助手与提醒分别注册assistant/reminders内置插件，只要求workspace，不互相作为硬依赖。每个插件声明自己的公共服务、命令、能力和生命周期；助手经公共服务访问提醒和其他业务。界面在运行时effect中挂载，关闭即清除命令/页面、观察器、计时器和入口；助手的业务调度/目录/相关索引从prototype-modules移至assistant-plugin。提醒的UI、纯规则和存储/OS调度单独成文件，不由助手创建。

主进程分别创建两个平台实例，保留旧IPC契约作为路由；本地页面和插件开关双重校验。关闭助手中止API请求；关闭提醒串行取消OS任务而不删记录，重新开启只恢复未来/每日任务；worker在投递前读取workspace中的reminders开关。排队但尚未开始的提醒写入也会重新检查状态。密钥、提醒和模块偏好仍在原data目录，不迁移数据文件或提高workspace版本。

## 已有模型的职责

2026-10-25 增加 `apps/mobile/` Android Beta 宿主，具体见 [手机版说明](../apps/mobile/README.md)。构建时按 Desktop 运行白名单复制纯渲染资源和轻量 core 日期模块；`mobile-entry` 在启动前注入原存储桥契约，然后加载同一插件运行时。手机只替换布局与平台边界，不复制任务、笔记或对象模型，不依赖 Electron 或 React/Web 数据库。Java Activity 只服务包内 HTTPS 虚拟源资产，同步保存由 AtomicFile 完成并检查 revision；文件导入在 JS 中复用原完整校验、预览与确认。本地缓存仍非权威。CSP 禁远程脚本/iframe，主工作区 WebView 拒绝网络请求；beta.2 在无本地桥的独立 PortalPage 承载 HTTPS 教务登录与抓取，APK 仅为该页面增加 Internet 权限。公开网页在线抓取仍未移植。shared/packages/platform 目前仍只有 Web 实现，不能把独立的 Android 原生宿主写成该包已经完成适配。

- Desktop `courses[]` 是一项排课安排，同一门课可能有多项；`unplacedCourses[]` 保存无明确星期/节次的教务记录，不生成假时间。
- Desktop task/plan 共用 planning 规则和“事项”界面，仍分别存在 tasks/plans 集合中以兼容来源和 ID；kind 不限制时间类型。事件/考试共用一个选项，兼容旧考试标签，不另建事件库；分类按 anchor，事件/考试、截止、区间、重复和阶段共用编辑。
- Desktop object-view 以可选 objectView 存课程/项目/主题和精确来源引用；object-view-ui 聚合原课程、事项、笔记、网页正文，不另存正文或完成状态。引用包含集合，排课另含课表 ID；一来源一主归属，事项与归属同次事务。对象可填写完成标准，事项保存 goal/completionCriteria 与 courseOrigin（课表/课程/原日期及标题快照）；来源删除保留提示，不重连同名新记录。
- examples 统一开发者模式守卫与示例可见性；读取投影过滤、完整集合写回，关闭开发者模式不删除任何示例。
- Desktop calendar 从既有事项及课表有效课次/调停课标记派生，不另存课程或完成状态。课表可选 adjustments 以课程 ID 与原日期建立身份，修改调入时间不重编号；今天和 ICS 同源。
- Desktop journal 以可选子版本保存文字、日期、分类、标签、修订、编辑/提炼草稿；稳定身份、归档/回收站与对象引用保留。确认提炼由 items 服务原子提交原事项、主归属及确认状态，不在笔记内复制事项。停用释放资源并保留数据。
- Web Block 表示时间模板，Occurrence 可重建；Note 等类型的存在不代表两端已有完整知识库、记账或提醒功能。
- data、会话、原文、导出和备份统一在桌面 data 目录，格式与兼容边界见[数据格式](../apps/desktop/DATA_FORMAT.md)。
- Desktop 迁移包由主进程 workspace-transfer 负责选取后的读取、校验和原文落盘；渲染层只发起预览/确认，业务提交复用 prepareWorkspaceRestore 与 workspace-file 原子备份，成功后 adopt 已保存快照。应用版本不等于存储格式版本；未知新格式拒绝，旧格式集中转换。

## 本轮设计的改变：增加组织上下文

对象回答“围绕谁”，事情回答“要办成什么”，活动和安排回答“什么时候发生、什么时候投入”。时间模板仍负责时间，不能负责所有目的、资料和费用。

对象 Beta 提供手动主归属、聚合详情与原功能跳转；课次来源按原日期识别，事项可设多段独立投入，今天按原事项汇集。阶段时段可挂 phaseId；重复时段挂 occurrenceDate，完成原定那次而非执行移动后的日期。多对象、自动整组排期与完整领域工作台仍未实现。

产品语言、示例和页面分工见[对象与事情设计](product/整体设计/对象与事情设计.md)；字段、身份、查询、删除和迁移见[对象关联与迁移](features/对象关联与迁移.md)。

## 分层约束

1. core 保持纯函数，未来增加对象/引用/逻辑课次规则，不依赖 DOM、数据库或网络。
2. data 提供对象与关联查询、引用校验和原子用例；时间/课程调整后按既有规则重建课次并通知读取方。
3. ui 保留可复用展示契约；各功能模块不直接导入彼此的实现。
4. Desktop 可先通过既有 Storage/主进程接口适配关联服务，不借本任务更换数据库或 UI 技术栈。
5. 关系的唯一来源、稳定 ID、完成语义、失败回滚与备份兼容先明确，再增加总览视图。

## 当前与下一步的边界

最新交付为 0.3.0，包含笔记 N1/N2、普通事项多时段与迁移包；本轮本地扩展课次来源、阶段/重复安排和公开提供者聚合查找。查找由 workspace 注册 search，调用业务公开查询而不读私有键；按类型/主归属与关键词过滤，不新增索引或正文副本。通用知识库、记账、外部插件与跨端数据互通收录于[想法库](ideas/README.md)，按[下一轮任务](待完成任务库/README.md)选定范围推进。保留外层 schema 与事项两份集合，没有迁移用户实际资料。

笔记界面名称与内部 journal/notes 身份分离。用途使用可选枚举，默认未分类；旧 daily/reflection/experience 在查询和显示层映射到见闻/复盘，权威记录及草稿保留原 kind，编辑未改变用途时也不重写。用途、标签与对象关联分别负责内容性质、主题与归属，归档/删除仍是独立状态。

## 内置插件底座（现有 Desktop 业务已统一接入）

2026-10-21 按用户“全部改造”的新范围完成当前内置业务的数据、互通和生命周期迁移；此前小步记录不再代表当前缺口。Electron、HTML/CSS/ES Modules 与原界面保持，Web 独立。完整入口、契约与图示见[内置插件接口](development/内置插件接口.md)。

- workbench-host 管服务版本、命令、页面、事件与 scope；plugin-runtime 按清单/依赖激活，拒绝循环与错版，失败释放本次注册。停用撤销服务、命令、监听、周期定时器及平台订阅，重新开启只安装一份。旧 use 代理永久失效，UI 的 client 每次重连。
- workbench-services 是提供者组合入口；课程读写/批量/作息/调停课/文件和教务导入、事项、对象编辑与聚合、笔记、网页采集均经领域服务。今天、日历和总览经聚合提供者查询，失败来源有明确提示，其他来源继续显示。prototype-modules 保留既有界面与装配，不持有业务集合读写权限。
- record-router 按 collection/id/课表范围检查原记录，再路由所属功能命令；跨模块不模拟按钮点击。found/missing/hidden/disabled/unavailable 分开，关闭不删除关系，缺失不找同名替代。
- plugin-storage 按声明检查键和关联事务权限；设置 UI 只有偏好键。旧示例来源兼容仅提供 URL/taskId 元信息，不暴露其他提供者的网页正文。原型存储方法保留接收者，事务回滚读取完整原文，不能用展示投影替代备份。
- 原 workspace/preload 继续作为权威适配器，所有数据仍在同一 data。恢复在内存准备旧课表/选择后一次提交，失败不留下半恢复状态；旧 ID、未知扩展、tasks/plans、正文/草稿和外层 schema 均保留。事件提交后才发送来源/修订/序号等元信息，观察者或诊断失败不冒充写入失败。
- 网页与教务长操作携带代际令牌，关闭再开启也不能接收旧结果；UI 旧回调不覆盖新忙碌状态。主进程 platform-permissions 再查本地主框架、功能开关及工作区代际，网页原文落盘前再次校验，教务停用释放原窗口/视图。原网络超时保留，不宣称已中止远端请求。

事项归属与网页确认继续通过同一工作区内的同步准备/原子提交，准备不能写存储、异步等待或覆盖事项集合；不是分布式事务。课程编辑、批量、作息和导入检查绑定快照，隐藏课程及其调整在可见编辑时保留。笔记保存失败继续拦截切页、停用与退出。

当前是可信内置代码的完整迁移，能力声明不等于第三方沙箱。第三方隔离/安装/SDK、Web 运行时适配与多对象关联仍未实现。本轮没有新增框架依赖、封装或发布；公开 v0.3.0 保持原交付。运行事实见[交接](HANDOVER.md)，取舍见 ADR-019/021/022。

## 2026-10-30 · 诊断与提醒同步完善

保留同步宿主架构，新增只读运行时诊断：期望开关、实际状态、服务依赖/版本、可计数注册及最近激活/效果清理错误。host.inventory原返回结构不变，独立resourceInventory提供owner元信息。开发者模式下的插件管理按需展示；主进程对原生诊断另查本地页面与developerMode，允许在提醒关闭时读取暂停状态，不返回业务记录。

提醒平台仍串行执行写入与同步，reconcile在入队时固定本次开关目标，防止快速关开遗漏中间取消；同步失败令applied未知，重开不再误判已同步而跳过部分已取消任务。诊断区分desiredEnabled、appliedEnabled、pending和最近错误。现有20秒Windows辅助进程边界、ticket失效和worker开关守卫保持；未引入通用异步dispose或跨系统事务。实际接口见[提醒契约](development/内置插件接口.md#reminders-v1--提醒公共契约2026-10-30)。

## 2026-10-30 · 桌面迁移与原生提醒

workspace-transfer继续组织业务及附件；reminder-transfer只负责可迁移字段、摘要/指纹和文件恢复日志，reminder-platform负责串行替换与目标设备系统任务。迁移包升到v2，工作区和提醒字段版本均保持1，v1读取兼容且缺少提醒时保留本机记录。主进程锁住迁移期间写入，启动先恢复日志再加载工作区，避免缓存读取半迁移资料；日志清理失败保留写锁到重启。

含提醒时先保存完整旧.jiwei，业务提交前失败恢复文件，提交后系统任务失败返回可见警告。原生OS不是跨文件事务参与方，不保证迁移中的提醒投递时效。密钥和登录隔离不变，Web与手机本轮不改；现有旧客户端拒绝v2。格式与备份位置见[数据说明](../apps/desktop/DATA_FORMAT.md)。

## 2026-10-30 · 对象到笔记、今天到事项

对象通过notes.capture命令传发起对象，journal在新建草稿保留pendingObjectId；正式发布经现有跨键事务同时保存笔记与对象引用，草稿与正式记录分开，编辑不重新分配归属。今天仍是查询投影，只用公共items.toggle写原事项；日期计算复用planning纯函数，改期重复按原定日期完成。今天投影增加date用于点击前的跨日校验，未新建完成集合或改变插件装载机制。

快速安排仍归items：item-schedule-ui负责小表单与同范围生命周期，items.schedule以打开时快照检查冲突，追加原executionSlots并沿用原子保存。时段ID在打开时确定以支持幂等重试；今天、日历、对象继续查询原记录，不另存今天任务或创建系统提醒。

## 网页Demo工具数据与编辑入口 · 2026-11-16

当前concept静态Demo的时间线/项目/日历共用原事项及记录编辑器；收件安排在显式保存规范事项时才移出原收件，撤销还原同一快照。独立工具增加可选tools备份数据（专注时长、文献清单），运行中的计时会话只留内存，关闭/移除暂停、离页清理；原桌面架构不变。具体提交点、兼容和本地验证见[网页契约](development/参赛概念页独立功能契约.md)及[当前交接](HANDOVER.md)。
