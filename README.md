# 几微 · JeeWeave

几微是本地优先的学习与个人工作台。桌面端用于日常开发和体验，参赛工作台用于展示通知收录、课程事项、备考、模板和助手等流程。

- **体验桌面**。使用 [桌面调试入口](apps/desktop/debug.cmd)，或查看 [Windows 已发布版本](https://github.com/ArrSk/JeeWeave/releases)。
- **体验 Harness**。在 Windows 双击 [启动 Harness 终端](启动Harness终端.cmd)，输入 `/base.help` 查看命令。[终端示例](apps/cli/README.md) · [功能提炼进度](harness/plugins/payathon/README.md)
- **查看参赛站点**。[站点体验与部署](apps/demo/README.md) · [StudyHack 与 PAYATHON 赛事档案](showcases/README.md)
- **接手开发**。[当前进度](docs/PROGRESS.md) · [仓库演进方案](docs/development/现行流程/仓库设计与终端开发.md) · [服务端架构与迁移](docs/development/现行流程/服务端架构与迁移.md)

2026-11-12：本地源码版本 **0.5.0-beta.2**，包含本轮事项密集阅览、无日期找回、经纬日历及助手入口优化。验证与边界见[本轮验收记录](docs/history/records/2026-11-12-本轮桌面优化验收.md)。本次仅本地 Git 提交，未生成新安装包或发布到 GitHub；下方已发布下载仍为 beta.1。

2026-11-13 本地源码体验：助手可接续本次会话已确认的事项，预览后修改名称、备注、完成标准、截止及已有执行时段，也可为原事项新增执行段；每周计划可先确认原定日期，再为该次新增执行。同名事项和多段执行先选择目标，过期草稿拒绝覆盖。工作台/经纬真实模型相关路径已验证；整组重复规则、已有重复段改期和阶段安排仍用原编辑器，会话引用不跨重载保存，尚未打包发布。

2026-11-12 本地体验：经纬页头增加易发现的“全局助手”按钮；对象视图名称按用户反馈恢复原名，原记录身份及助手能力不变，尚未打包发布。

2026-11-12 本地源码：经纬日历增加日期跳转、实际范围和显示筛选，跨范围安排标记持续中并保留真实起止日期，课程显示停课/调出/调入状态；继续编辑原事项/课次。尚未打包发布。

2026-11-12 本地源码：今天页明确显示未定日期事项数量，经纬四布局均可找回；两套日历在日期内容前提供未定日期折叠区，沿用当前对象和显示筛选，打开原事项编辑。尚未打包发布。

2026-11-12 密集体验更新：事项示例扩至 131 条、8 个归属，包含长标题、无日期、逾期、重复与大量已完成记录；重复导入保留修改。工作台紧凑列表重整为清单行，分清筛选、显示和分组；两套骨架归属分组减少重复信息。`node apps/desktop/demo-items.cjs workbench` 打开新版独立密集示例。

2026-11-12 补充：工作台骨架的事项页同样支持紧凑/详细切换、按归属浏览及已完成折叠与恢复。`node apps/desktop/demo-items.cjs workbench` 打开独立示例，原经纬示例入口保留。

2026-11-12：桌面本地源码的经纬事项页新增紧凑阅览、按归属浏览（含无归属）、已完成折叠与恢复。点击标题仍编辑原事项。运行 `node apps/desktop/demo-items.cjs` 可打开独立示例体验，资料保存在专用手动预览目录，不影响真实工作区；本项尚未打包发布，呈现待用户反馈。

2026-11-09：桌面 **0.5.0-beta.1** 已完成源码与 Windows 成品验收并发布[预发布版](https://github.com/ArrSk/JeeWeave/releases/tag/v0.5.0-beta.1)：[Windows x64 ZIP](https://github.com/ArrSk/JeeWeave/releases/download/v0.5.0-beta.1/jeeweave-0.5.0-beta.1-Windows-x64.zip) · [SHA-256](https://github.com/ArrSk/JeeWeave/releases/download/v0.5.0-beta.1/jeeweave-0.5.0-beta.1-Windows-x64.zip.sha256)。源码位于 `pc` 分支；范围和检查见[发布准备](docs/history/records/2026-11-09-0.5.0-beta.1本地发布准备.md)。下方 0.4.0 链接保留原稳定版本指向。

2026-11-09：桌面本地源码完成阶段①②收尾，可从对象全貌进入按日/周/月筛选的日历，并查看关联课程所在课表；日历原位编辑保留原周，截止、执行时段与提醒分别操作。提醒支持保留原 ID 的编辑/改期。集中检查与实际边界见[验收记录](docs/history/records/2026-11-09-阶段1-2桌面验收.md)，使用 [desktop/debug.cmd](apps/desktop/debug.cmd) 体验；AI 两阶段留待下一轮。

新读者和开发者先读[几微项目总纲](docs/product/整体设计/项目总纲.md)，了解产品缘起、按需组装和账户同步方向。产品体验和底层特色见[App 特色与卖点](docs/product/App特色与卖点.md)。体验、信息结构、AI 与工程取舍见[设计原则](docs/product/整体设计/设计原则.md)。收费、成本和付费验证见[营收模式](docs/product/营收模式.md)。

2026-11-02 经纬今天页按修复单接入经线刻度、真实安排纸条、批注和此刻点；Ctrl+K仍为原查找，Ctrl+P打开页面面板。先交今天页体验，其它页面仍用原呈现，未开放其它布局，详见[修复记录](docs/history/records/2026-11-02-桌面骨架实施记录.md#phase-1-fix)。

2026-11-02 经纬第1期接入真实桌面页面，提供三个尺度、线头导航、Ctrl+K页面面板和原资料搜索；插件开关同步导航。重开desktop/debug.cmd → 设置 → 骨架 → 经纬。其余三布局待后续，范围见[实施记录](docs/history/records/2026-11-02-桌面骨架实施记录.md#phase-1)，未打包发布。

2026-11-02 桌面本地新增「设置 → 骨架」：工作台保留七布局，经纬提供可返回的底盘预览。业务导航与四套经纬布局尚未接入，见[实施记录](docs/history/records/2026-11-02-桌面骨架实施记录.md#phase-0)。运行 desktop/debug.cmd 体验，未打包发布。

2026-10-31 桌面重设计已在本地源码接入：按设计规格统一纸面/细线界面、澄纸与墨夜等配色、原生输入增强、今天时间轴和柔和切页；搜索仍就地展开，完成后5秒可撤销，拖动或键盘可新增执行时段。原业务资料与接口保留，240项桌面单测及隔离界面检查通过。使用 [desktop/debug.cmd](apps/desktop/debug.cmd) 体验，详细范围见[交接说明](docs/HANDOVER.md)；尚未打包发布，手机待电脑端确认后再移植。

2026-10-31 桌面本地源码：设置新增七种布局（文字侧栏、图标侧栏、顶栏、左侧悬浮栏、底部 Dock、悬浮岛、专注菜单），与八套设计精选配色独立搭配；原九套主题与自定义颜色保留。支持悬浮栏拖动/复位与可关闭的轻柔粒子，默认保留原布局与配色。通过 desktop/debug.cmd 本地体验，尚未打包或发布；手机暂不移植。


作者：**[ArrSk](https://github.com/ArrSk)**。

几微是一款按需组装的个人工作台，用户可以选择基础组件，围绕关心的主题或对象组织通知、资料和行动。课程与学习是最早落地的场景。提供 **Web/PWA**、**Windows Desktop** 和复用桌面业务的 **Android Beta**；资料默认保存在本机，教务导入与网页采集按需访问对应网站。

设计正在向“围绕一件事组织日常”演进。Desktop 本地开发版的对象视图 Beta 可按课程/项目/主题关联排课、事项、笔记及网页原文，返回原功能编辑；普通事项支持多段执行安排。今天主页集中显示明确包含今天的日程，其他待处理事项放入可折叠的独立弹窗。这些功能已纳入 Windows 0.3.0 交付。先读[对象与事情设计](docs/product/整体设计/对象与事情设计.md)，全部说明按对象和用途见[文档导航](docs/README.md)。

[Web 在线入口](https://arrsk.github.io/JeeWeave/) · [Web 文档](apps/web/README.md) · [Desktop 技术框架](apps/desktop/README.md) · [目录与文件说明](docs/开发目录说明.md) · [两端功能对照](docs/development/桌面与网页版功能对照.md)

2026-10-24 本地源码新增：事项目标与完成标准、具体课次布置来源、阶段/重复事项的独立执行安排、跨模块查找；两端按 DeepSeek 观察报告优化导航与弹层，Web 适配手机宽度。以上尚未发布，现有 0.3.0 下载不含这些改动；体验与边界见 [HANDOVER](docs/HANDOVER.md)。

项目处于持续开发阶段。英文名称现为 **JeeWeave**；GitHub 仓库统一为 **ArrSk/JeeWeave**，Pages 使用 **/JeeWeave/** 路径。本次 Windows Desktop 交付版本为 **0.4.0**，Web 保留独立的浏览器/PWA 体验。[GitHub Release](https://github.com/ArrSk/JeeWeave/releases/tag/v0.4.0) · [Windows x64 ZIP](https://github.com/ArrSk/JeeWeave/releases/download/v0.4.0/jeeweave-0.4.0-Windows-x64.zip) · [SHA-256](https://github.com/ArrSk/JeeWeave/releases/download/v0.4.0/jeeweave-0.4.0-Windows-x64.zip.sha256)。完整解压后双击“几微.exe”，保留同目录运行资源。源码通过 Git 提交，成品通过 Release 分发；两者均不包含个人资料或登录状态。

2026-10-30本地桌面源码进展：设置中的v2迁移包已纳入三类提醒及处理状态，增加冲突/过期预览、完整备份与中断恢复；对象内可直接记关联笔记，今天可完成事项、指定的那次重复安排，并用小表单快速安排执行时间。尚未打包或发布，旧桌面/现有手机不能读取v2包；API密钥仍按设备配置。详见[桌面迁移说明](apps/desktop/README.md)。

## Windows 0.4.0

本版包含全局AI助手（默认Flash-1017、可编辑草稿、确认执行、语音/图片入口）、独立提醒（定时/静默/长期）、两个独立插件开关及此前新增的事项/笔记/对象功能。作者ArrSk。完整解压ZIP后双击几微.exe，在“设置 → AI与模型”填写自己的API配置；安装包不含个人资料或密钥。旧版业务数据可通过设置的数据迁移导入，原生提醒和API密钥目前不包含在.jiwei包中，需要另行设置。Android APK不随此次Windows发布更新。

## 分支与共用代码

| 分支 | 用途 |
| --- | --- |
| [main](https://github.com/ArrSk/JeeWeave/tree/main) | 共用代码与经过验收的集成基线 |
| [web](https://github.com/ArrSk/JeeWeave/tree/web) | 网页/PWA，主要维护web目录 |
| [pc](https://github.com/ArrSk/JeeWeave/tree/pc) | Windows桌面，主要维护desktop目录 |
| [mobile](https://github.com/ArrSk/JeeWeave/tree/mobile) | Android，主要维护mobile目录 |

共用改动在main提交一次，端分支通过merge引用原提交，不复制文件或反复cherry-pick。各分支保留完整源码树，保证桌面/手机共用业务及工作区构建依赖可用。初次分支建立共享同一提交，后续按端独立演进。开发步骤见[三端分支协作](docs/development/现行流程/分支协作.md)。

## 两个客户端

| 能力 | Web / PWA | Windows Desktop |
| --- | --- | --- |
| 多课表、周/日视图、课程增删改 | 已实现 | 已实现；七色选项、逐周编辑、课程信息完整换行 |
| 周次、单双周、连堂、逐学期作息 | 已实现 | 已实现 |
| 阅读字号与课表密度 | 标准/大字、紧凑/宽松 | 已移植，偏好随 data 保存 |
| 批量课程编辑 | 名称、星期、节次、周次 | 名称、教师、地点、星期、节次、周次 |
| 批量作息与外观 | 作息重排及外观设置 | 分时段批量作息、9 套主题与自定义背景/文字 |
| 单次调课、停课与恢复 | 已实现 | 已实现；课表/今天/日历及 ICS 同源 |
| 今天、计划、待办、示例导入 | 已实现 | 统一为“事项”入口和编辑器；含事件/考试、阶段，示例仅在开发者模式显示 |
| 待办与计划日历 | 未实现 | 默认月视图，可切周/日；事件/考试按时段定位，具体截止显示为时间点 |
| 课程文件导入/导出 | CSV / ICS，先预览确认 | CSV / ICS，可编辑预览、重复跳过/冲突提醒 |
| JSON 数据备份 | 导出及恢复 | 版本化导出、确认恢复及旧桌面快照兼容；开发者可备份后清空全部本地数据并重启 |
| 南邮 WebVPN 实时课表导入 | 未接入 | 手动登录后导入；保留合并节次、单双周与待安排记录 |
| 公开静态网页整理 | 未接入 | 原文、重点、可编辑行动草稿，确认后加入待办 |
| 对象视图 Beta | 未实现 | 课程/项目/主题集中展示排课、事项/阶段、笔记和网页资料，支持双向跳转 |
| 笔记 | 未实现 | 0.3.0：可选用途、草稿、时间轴、搜索、归档与导出；对象归属、选文确认提炼事项及双向来源跳转 |
| 内置功能开关 | 已实现 | 本地源码插件管理内 10 项开关；计划/待办合并为事项，含对象视图与笔记，关闭保留资料 |
| 内置插件底座 | Web 独立维护 | 0.3.0：现有业务统一服务、引用路由、命名空间及启停生命周期 |
| QQ / 微信群消息整理 | 未实现 | 开发暂停；界面及接收已停用，原代码和历史资料保留 |
| 运行方式 | 浏览器 / PWA | Electron 免安装文件夹 |

本地桌面源码已加入可开关的全局AI助手和定时/静默/长期提醒；此前已发布的0.3.0包不包含它们。记账、完整知识库、第三方插件运行时、跨端同步及原生锁屏闹钟尚未实现。客户端分别保存，不会自动同步。

2026-10-25 新增 [Android Beta](apps/mobile/README.md)：复用桌面端内置业务，轻顶栏、侧滑目录与触屏编辑；离线 APK 面向 Android 8.0 以上、WebView 108 以上设备，不需要 Google 服务。支持课程、事项、日历、笔记、对象和手动工作区迁移。手机教务登录/抓取已本地实现，公开网页在线抓取仍待移植，真机待验；纯鸿蒙 NEXT 不支持 APK。本地包位于 mobile/release，尚未上传 GitHub。

2026-10-21 本地开发版已加入[笔记首版](docs/product/随记功能与开发流程.md)，支持无标题记录、即时草稿、按日回看、标签/日期搜索、归档/回收站及 Markdown 导出；随同一 data 备份和迁移。新增[内置业务宿主](docs/design/插件化底座与迁移流程.md)，统一服务、命令、导航与资源清理，笔记通过它接入。10 月 22 日本地版已接通笔记对象归属、选文确认提炼事项、普通事项多段执行安排及今天/日历投影，完整第三方插件运行时尚未实现。以上改动已纳入 0.3.0；使用 Release ZIP 或 desktop/debug.cmd 体验。[总纲与愿景](docs/product/整体设计/项目总纲.md)、[待完成任务库](docs/待完成任务库/README.md)与[案例调研](docs/research/随记与插件架构案例.md)区分当前实现和后续目标。

## 界面

![几微桌面课程表](docs/assets/desktop-timetable.png)

*使用虚构测试数据，截图为此前的课程表界面。桌面侧栏按内置功能开关显示；记账和外部 AI 尚未实现。Web 窄屏示例见 [Web README](apps/web/README.md)。*

## 技术与代码边界

| 部分 | 当前技术 | 数据存储 |
| --- | --- | --- |
| Desktop | Electron 44、Node.js、原生 HTML/CSS、JavaScript ES Modules、受限 IPC、electron-builder | 版本化 workspace.json；业务、会话、原文和设置集中在 data |
| Android Beta | Java Activity + 系统 WebView，复用 Desktop 的 HTML/CSS/ES Modules 与可信插件；官方 SDK CLI 构建 APK | 应用私有 files/data/workspace.json，AtomicFile、上一版与导入前备份；系统文件选择导入/导出 |
| Web | React 19、TypeScript 5.9、Vite 7、Tailwind CSS 4、Zustand 5、vite-plugin-pwa | IndexedDB / Dexie 4，经公共仓储访问 |
| 参赛站服务端 | Node.js 24、ES Modules、HTTP 入口，提供账号、支付权益、官方 AI 和可选同步 | 账号文件与 SQLite，部署使用持久卷 |
| Core | Zod 4、日期/教学周/课次规则 | 纯逻辑；桌面当前只直接复用轻量日期模块 |
| 验证 | Vitest、Node 内置测试、真实 Electron 隔离交互、生产产物检查 | 测试使用虚构数据和独立会话 |

```mermaid
flowchart LR
  Desktop["Desktop：Electron + HTML/CSS/JS"] --> Calendar["core 轻量日期模块"]
  Desktop --> Local["桌面 data/workspace.json + 会话和原文文件"]
  Web["Web：React / PWA"] --> Core["core 模型与时间规则"]
  Web --> Data["data 仓储与服务"] --> IndexedDB["Dexie / IndexedDB"]
  Web --> UI["ui 公共组件"]
  Web --> Platform["platform Web 实现"]
```

桌面和网页有各自的界面与启动入口。公共层的统一模型、UI 和仓储目前主要服务 Web；桌面尚未完成统一仓储迁移。桌面进程划分、教务浏览/抓取与安全设置详见 [Desktop README](apps/desktop/README.md)。

## 仓库结构

```text
JeeWeave/
├─ apps/cli/                Harness 终端示例
├─ apps/server/             账号、支付权益、官方 AI 和同步
├─ harness/
│  ├─ base/                 插件加载、工具注册与统一调用
│  └─ plugins/              作业插件与参赛工作台能力的提炼
├─ desktop/                 桌面源码、调试/封装入口与回归测试
│  ├─ README.md             Desktop 技术框架与数据说明
│  └─ tests/                教务模拟、交互、成品启动检查
├─ web/                     独立 React / PWA 客户端
│  ├─ README.md             Web 架构、开发和部署说明
│  ├─ src/                  页面、设置、状态与样式
│  └─ tests/                隔离浏览器交互检查
├─ mobile/                  Android Beta，复用桌面业务
├─ sites/jeeweave/          参赛工作台与公开体验产物
├─ showcases/              StudyHack、PAYATHON 等交付档案
├─ shared/packages/         core、data、ui、platform
├─ scripts/                 构建、预览与维护工具
├─ docs/                    使用说明、技术记录和虚构数据截图
├─ .github/workflows/       Web 检查与 Pages 部署
├─ package.json             工作区命令及桌面封装配置
├─ pnpm-workspace.yaml      工作区与安装设置
├─ 启动Harness终端.cmd       Windows 双击启动终端示例
└─ pnpm-lock.yaml           锁定依赖版本
```

上图列出当前源码位置。桌面、Web、Android、Demo 和服务端均从对应的 `apps/` 目录开发。[仓库设计与终端开发](docs/development/现行流程/仓库设计与终端开发.md)

`node_modules`、`dist`、`apps/desktop/release`、本地缓存、备份与个人资料由忽略规则排除，不作为源码提交。Windows 成品将来发布时使用独立分发包，不携带自己的 data。

## 开发运行

首次接手先看[当前开发进度](docs/PROGRESS.md)，再按[开发流程与桌面环境](docs/development/现行流程/开发流程与桌面环境.md)运行隔离启动检查。

准备 Node.js **22.12+**（本机验证使用 Node 24）和 `package.json` 指定的 **pnpm 11.25.0**。以下命令在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
```

| 目标 | 命令 |
| --- | --- |
| Web 开发，默认端口 5273 | `pnpm dev` |
| Web 生产构建 / 预览 | `pnpm build` / `pnpm preview` |
| 下载/检查 Electron 运行时，首次需要网络 | `pnpm exec install-electron` |
| Desktop 开发启动 | `pnpm desktop:run` |
| Windows x64 免安装封装 | `pnpm desktop:package`，先确保 Electron 运行时就绪 |

Windows 可使用 `apps/desktop/debug.cmd` 启动桌面端，在“设置 → 开发者模式”显示示例入口与抓取原文；`apps/web/启动开发服务器.cmd` 启动网页开发。最终桌面包自带运行时，使用者无需安装开发工具。

Electron 二进制下载与镜像设置见[官方安装说明](https://www.electronjs.org/docs/latest/tutorial/installation)。封装输出在 `apps/desktop/release/`；当前封装及原路径启动验证依赖 Windows/PowerShell。

## 检查

```sh
pnpm typecheck
pnpm test
pnpm desktop:test
pnpm build
pnpm smoke
pnpm check:repo
```

需要交互验证时，构建 Web 并准备 Electron 运行时后运行 `pnpm web:test:ui`；桌面交互、教务读取与成品检查命令见 [Desktop README](apps/desktop/README.md#验证)。Windows 另可用 `pwsh -NoProfile -File scripts/verify.ps1` 完成类型检查、Web/公共层单测、生产构建与 smoke；桌面测试仍需另行执行。

类型检查、单测、产物和分项交互的最新实际范围见 [HANDOVER](docs/HANDOVER.md)，不代表未测试设备或所有学校都已支持。

## 数据与当前限制

Web 资料保存在浏览器当前来源的 IndexedDB；桌面开发数据在 desktop/data，成品数据在 exe 同级 data。0.3.0 可在设置中导出单个迁移包，或选择旧数据文件夹/JSON，预览兼容情况后备份并导入；公开 0.2.1 仍使用整目录复制。步骤与边界见 [桌面数据说明](apps/desktop/DATA_FORMAT.md)。Web 和桌面 JSON 使用独立契约，不能互相恢复。

教务认证由用户在学校页面手动完成，当前适配以南邮 WebVPN 实测为准。公开网页采集只处理静态文本，使用本地规则生成草稿，不调用外部 AI。Windows 成品尚未可信签名，可能显示应用信誉警告；macOS/Linux 成品、自动更新及手机真机覆盖仍待后续工作。

## 文档与协作

- [Web README](apps/web/README.md) / [Desktop README](apps/desktop/README.md)：各端当前框架、运行方法和边界。
- [GitHub 提交审查稿](docs/HANDOVER.md)：本次整理范围、源码边界及待审查事项。
- [文档导航](docs/README.md) / [逐文件用途索引](docs/文件用途索引.md)：查找说明与代码入口。
- [项目开发想法库](docs/ideas/README.md)：按可持续嵌套的文件夹收纳未成熟、未排期或暂停的设想，先记录，再按需要细化。
- [使用说明](docs/guides/使用说明.md) / [交接记录](docs/HANDOVER.md)：操作方法与实际验证记录。
- [架构与长期设计](docs/ARCHITECTURE.md) / [决策](docs/DECISIONS.md) / [总纲与愿景](docs/product/整体设计/项目总纲.md)：其中的未来方案不等于当前能力。
- [下一轮任务与验收](docs/待完成任务库/README.md) / [已归档路线图](docs/history/ROADMAP-2026-11-11.md)：历史排期不再约束当前开发。

维护规则见 [AGENTS.md](AGENTS.md)。修改后执行对应检查，使用虚构样本，不提交账号、Cookie、个人 profile 或真实课表。`pnpm save` 会提交并推送，不作为日常验证命令使用。

## 许可

[MIT](LICENSE)。Electron 等依赖按各自许可证分发，Windows 包保留随运行时附带的许可文件。
