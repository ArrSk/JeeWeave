# 桌面数据目录与格式

## 骨架偏好 · 2026-11-02

独立键 `jiwei-desktop-skeleton-v1` 的JSON字符串保存在既有 `data.extensions` 同名项：`{schemaVersion:1,skeleton:"workbench"|"loom",loomLayout:"jingwei"|"ripple"|"atlas"|"stage"}`。外层格式/版本/字段不变，导出恢复沿用扩展槽；旧客户端保留未知扩展项。读取缺省或损坏值回落workbench+jingwei，保存严格校验，写盘失败保留旧状态。工作台原布局仍保存在preferences.layout，跨骨架不重置；第0期loom只提供预览，四布局值暂不开放选择。

## 桌面布局偏好 · 2026-10-31

工作区外层 schemaVersion 仍为1。新增 preferences.layout：{ schemaVersion:1, layout:"sidebar"|"rail"|"top"|"float"|"dock"|"island"|"focus", particles:boolean, position:null|{x:number,y:number} }。坐标为可用移动范围的0–1比例，窗口缩放后重新夹在可见范围；固定布局不接受位置。旧数据缺省为文字侧栏、粒子开启、默认位置，不改变旧配色。受限偏好键为 jiwei-desktop-layout-v1，写入与现有业务快照一起原子提交，失败保留上次状态；不会触发业务集合修改。布局随工作区导出恢复，旧版JSON导入沿用原偏好。新增 studio-* 主题标识保留旧九套ID；旧成品/旧手机未保证支持新配色，仍使用新版电脑源码读取。



当前业务格式为 `jeeweave-desktop-workspace`，`schemaVersion: 1`；旧 `jiwei-desktop-workspace` 继续可读取，并在下次保存时升级。此格式属于 Desktop；Web 的 Dexie 备份仍使用自己的契约，不能直接互相恢复。

内置插件命名空间是同一工作区内的访问限制，不拆出新的数据目录或改变外层格式。停用不删除资料，未知扩展随备份保留；恢复先在内存准备旧课表与选择，再一次提交，失败保留完整原盘。接口与事务边界见[内置插件接口](../../docs/development/内置插件接口.md)。

## 目录

开发版固定在 `apps/desktop/data/`，成品固定在 exe 同级 `data/`。设置页显示实际绝对路径并可打开文件夹。测试通过 `JEEWEAVE_DATA_DIR` 使用隔离目录，旧 `JIWEI_DATA_DIR` 仍兼容，不碰真实资料。

```text
data/
├─ manifest.json             目录格式与相对路径清单，layoutVersion: 1
├─ workspace.json            业务数据主文件
├─ workspace.previous.json   上一次成功保存前的业务快照
├─ reminders.json            本机提醒记录
├─ reminder-receipts/        定时提醒投递回执
├─ reminder-transfer.pending.json  仅迁移期间存在的恢复日志
├─ profile/                  Chromium 会话、教务登录状态和兼容缓存
├─ captures/web-captures/    网页原文、元数据
├─ integrations/chat/        群消息本机接收密钥及未确认缓冲（主动开启后创建）
├─ exports/                  主动导出的业务 JSON、浏览器下载
├─ backups/                  恢复前业务快照、提醒迁移前完整.jiwei备份
├─ cache/                    可重新生成的磁盘缓存
└─ logs/                     错误与崩溃记录
```

开发者“清空所有数据”使用短暂的 `reset-request.json`，包含请求来源进程和工作区 revision；旧进程退出后、profile 和单实例锁初始化前执行。完整活动资料移动到 `backups/before-clear-…/data/`，该备份旁的 reset-manifest.json 记录清单及 complete/rolled-back/recovery-required 状态，原有 backups 不移动；不永久删除文件。请求的主进程来源、开发者开关、确认值和 revision 均检查，清空期间拒绝新业务写入；第二次启动若原进程仍存在则不提前处理。发生移动错误先回滚；未完整成功不加载新空数据覆盖旧资料。重置后的首次初始化跳过历史 profile 迁入，避免刚清空又恢复旧记录。

重置不升级业务 schema。恢复业务 JSON 不恢复登录会话；全量恢复须退出应用后从备份 data 恢复原文件，保留当前 data 副本及历史 backups。测试入口为 `pnpm desktop:test:reset`，使用新建隔离目录实测自动重启，不访问真实 apps/desktop/data。重启顺序依照 [Electron app 文档](https://www.electronjs.org/docs/latest/api/app#apprelaunchoptions)核实。

推荐在设置中导出 **.jiwei 迁移包**，到新版导入并确认预览；也可直接选择旧版应用/data 文件夹或业务 JSON。旧版不支持导出迁移包时，选择其 data 文件夹即可。只有 profile、尚无 workspace.json 的早期版本，需先在旧版导出 JSON；不猜读 Chromium 内部数据库。

迁移包为 UTF-8 JSON：format 是 jeeweave-desktop-transfer，当前桌面源码的 packageVersion 是 2，另含 appVersion、exportedAt、workspace、files 与 reminders；已发布0.4.0及旧手机包仍为版本1。工作区 schemaVersion 保持1。文件清单保存 captures 内相对路径、Base64 内容和 SHA-256；不包含 profile/Cookie、integrations 接入密钥、缓存、日志、exports 或旧 backups。总包上限 128 MiB，原文合计 64 MiB/10000 文件。应用版本与数据版本独立判断，未知新包/工作区/子模块版本拒绝，旧 jiwei 格式与平铺 JSON 按既有规则转换；平铺 JSON 的未知字段保存在 extensions 的 jiwei-legacy-export-fields。

预览不写盘，显示来源、格式兼容、数量及缺失原文提示；确认时检查当前 revision，先将原文写入 captures/migrations/transfer-… 独立目录，再进行带恢复前备份的原子业务提交。只改本次导入记录的原文目录引用，不覆盖旧原文。业务提交失败删除本次新目录并保留候选，可重试；成功后同步渲染缓存。恢复前业务快照保留原引用，其原文仍在原位，可单独导入快照恢复。登录状态不迁入或覆盖，新电脑需重新登录。

包过大或要保留同机登录环境时，仍可先退出全部几微窗口，保留副本，再将**整个 data** 复制到新版 exe 旁；不要混合新旧 profile 或 JSON。跨电脑的系统加密 Cookie 可能仍需重新登录。历史默认 profile 的一次迁入规则保留，原目录不删除。

## 提醒迁移（2026-10-30，本地桌面源码）

v2迁移包增加 `reminders: { schemaVersion: 1, rows: [] }`，包含定时、静默、长期注意及已处理状态。每条仅带可迁移字段：id、title、mode、archived、daily、at，以及可选date/lastFired；不携带源设备taskName。提醒编号保留，目标Windows任务名按目标data路径重新生成。容量上限200条，重复编号、无效时间或未知提醒版本拒绝。API密钥、教务登录与接入凭据仍不迁移。

预览显示三类提醒、已处理、同编号内容冲突、本机将移除以及过期单次数量，不写盘。**含提醒的包整体替换本机提醒，不按标题合并**；空rows明确清空提醒。v1迁移包和普通业务JSON不含提醒，保留本机提醒；选择旧data文件夹时读取reminders.json及有效回执。旧桌面/现有手机不支持v2，会拒绝新包，不保证向旧版回迁；手机继续保留旧版包或旧data副本。

确认时重查工作区revision与提醒指纹；预览后修改、或新增到期的提醒要求重新预览。先在 `backups/before-migration-<UUID>.jiwei` 写入原业务、附件与提醒完整备份，再生成恢复日志，取消旧系统任务、写新提醒及回执，最后提交业务工作区。提交失败恢复原提醒/回执/工作区及原系统任务；恢复系统任务失败会明确提示，备份仍保留。回执与旧原文不因业务记录重映射而丢失。

启动在加载工作区缓存前处理未完成日志：revision和数据指纹证明已提交则保留新资料，否则恢复旧资料并移除本次附件目录。日志清理失败后暂停后续业务/提醒写入，提示重启；损坏日志报错并保留data，不自动清空资料。此机制保护本地文件，不承诺跨操作系统任务服务的原子事务。

资料提交成功后才恢复符合条件的系统提醒；插件关闭时仅保存记录。过期或已经投递的单次不补发，每日提醒按目标本机时间计算下一次，不宣称已支持跨时区语义转换。系统注册失败时资料仍算已导入，界面保留警告及完整备份位置，可在提醒页重新注册；不会把系统任务失败伪装成资料全部回滚。迁移过程中的投递时效仍取决于系统，不保证补发。

## 业务主文件

```json
{
  "format": "jeeweave-desktop-workspace",
  "schemaVersion": 1,
  "revision": 1,
  "createdAt": "2026-10-17T00:00:00.000Z",
  "updatedAt": "2026-10-17T00:00:00.000Z",
  "data": {
    "timetables": null,
    "plans": [],
    "tasks": [],
    "webCaptures": [],
    "preferences": { "theme": "blue", "developerMode": false },
    "extensions": {}
  }
}
```

示例是初始化前的空结构。应用随后初始化至少一张课表；`timetables` 仍为 `{ activeId, tables }` 快照，每张课表含自己的 `courses` 和 `schedule`。网页记录沿用正文、来源、重点、草稿与确认状态；采集目录规范成 `captures/...` 相对路径。未知旧 `jiwei-*` 键放入 extensions，避免升级时丢弃未来扩展资料。

### 2026-10-20 对象视图 Beta 与示例可见性

可选 `data.objectView = { schemaVersion: 1, objects: [], links: [] }`，旧文件缺少时补空集合，不从标题推断关系，也不改原课程/事项身份。兼容存储键为 `jiwei-desktop-objects-v1`，映射到 objectView，正式数据仍在同一 workspace.json，未新增散落文件。对象保存 `id/type(course|project|general)/title/purpose?/status(active|archived)/createdAt/updatedAt`；示例额外带 `example: true`。

关系保存 `{ objectId, ref: { collection, id, containerId? }, title?, example?, createdAt? }`。collection 为 courseEntry/task/plan/capture，只有 courseEntry 必填课表 containerId；task 与 plan 相同 id 仍是不同来源。一个来源只能有一个主对象，对象可收纳多条课程安排。新关联检查来源真实存在且当前可见；对象保存/归档不改源记录，新增或编辑事项及归属通过既有事务一次写入。格式拒绝重复对象、重复主归属、未知版本及指向不存在对象的关系，保存失败保留旧快照。

来源删除后，旧关系允许保留为“来源已移除”的可解除引用，标题快照只用于识别，不充当第二份正文；不会自动关联重新导入的同名新记录。隐藏示例与来源删除分开处理。归档对象保留引用，不改变原事项完成状态。降级版本对该扩展的写入无损性尚未验证，升级/回退仍先保留整个 data 副本。

`preferences.developerMode` 决定示例入口和投影可见性，服务层同时阻止示例导入/示例网页草稿转事项。关闭不会删示例；若当前选中示例课表则切到真实课表，无真实课表时补空白课表供正常使用。确认的示例网页任务带 example，旧任务通过已记录的草稿 taskId 与来源 URL 识别，不能按标题猜测。JSON 备份仍包含隐藏数据，任何列表编辑不能以筛选后的集合覆盖完整存储。

### 2026-10-19 未排课记录的兼容扩展（字段说明）

每张课表可选 `unplacedCourses: [{ id, title, weekText, weeks, raw }]`，旧文件缺少此字段仍合法，schemaVersion 保持 1。它保存教务“其它课程”中未给星期和节次的记录，与 courses 一次原子提交、随课表切换及 JSON 备份/恢复保留；不填假节次、不进入周网格或今天课表。title 保留学校原文中的课程与教师组合名称，raw 保留该条完整原文，不猜测姓名分界。周次必须完整合法；按 raw 去重，未知字段仍原样保留。CSV 当前只导出有明确时间的 courses；完整迁移请使用工作区 JSON 或整个 data。

### 2026-10-18 课程颜色与编辑兼容

课程沿用现有 `color` 字段：空值为自动分类，显式颜色可为 green/blue/yellow/red/purple/orange/cyan；仍读取旧十六进制背景色及名称，未知旧颜色值保留。界面主题只改变呈现，不改课程保存值。`weeks` 与 `weekText` 沿用原字段，空 weeks 表示每周；逐周选择存显式周次，全部选中可简写，不能取消最后一周后意外变成每周。无效片段、超学期周次和倒置节次在提交前拒绝。编辑合并原记录，保留 id、createdAt 及其他已有字段；不提升 schemaVersion、不新增资料目录。

### 2026-10-18 群消息兼容扩展

工作区 v1 增加可选 `data.chatMonitor: { schemaVersion: 1, sources: [], messages: [] }`，旧文件自动补空结构。兼容缓存键 `jiwei-desktop-chat-monitor-v1`，进入同一快照/JSON 备份与恢复。来源包含 id/name、platform（qq/wechat）、transport（manual/onebot11/wechat-bridge）、accountId/groupId、enabled、keywords/excluded；最多 50 个，平台/方式/账号/群组合唯一。已有消息的来源不允许改身份字段，避免原文改属其他群。

messages 最多 500 条，包含稳定组合 id、sourceId、text、senderId/senderName、sentAt/receivedAt 与 draft（title/date/dateInferred/status，可选 taskId）。原文不截断、超限拒绝，不静默淘汰；引用来源必须存在。确认待办与 draft 状态通过一次事务写入，待办保留 sourceMessageId/sourceGroupId/sourceTitle/evidence；清理已处理消息后证据仍在待办中。截止日是用户确认后的值，规则建议不自动改课。

本机接收密钥单独保存 `integrations/chat/receiver-key.json`，缓冲为同目录 `pending.json`（schemaVersion 1、events 数组，最多 200 条）。HTTP 成功前原子落缓冲，界面成功写工作区后才 ack 移除；新上报并发到来继续排队处理。JSON 导出包含已导入群消息原文，不含密钥及未提交缓冲；完整迁移仍复制整个 data。JSON 恢复会停止接收，不覆盖独立密钥/缓冲，后续主动开启后按恢复后的来源规则重新筛选。接口只监听本机，应用重启不自动开启；协议与容量边界见[群消息说明](../../docs/research/CHAT_MONITOR.md)。

### 2026-10-18 作息与外观的兼容扩展

工作区仍为 schemaVersion 1，新增可选字段，旧文件不要求重建。每张课表的 `schedule` 仍保存实际逐节时间；可选 `scheduleBatch` 保存上次批量生成使用的参数：`schemaVersion: 1`、duration（分钟）、gap、longBreakEvery、longBreak，以及上午/午后/晚间三项 groups（id、label、start、count）。手工逐节微调以 schedule 为准，不强行反算或覆盖；旧表缺少参数时只推断表单初值，生成预览不落盘，保存才提交。

`data.preferences.appearance` 为 `{ schemaVersion: 1, preset, colors: { background, text, accent } }`，颜色使用 `#rrggbb`。preset 支持 blue/paper/forest/ink/violet/rose/ocean/amber/graphite/custom；原 theme 字段保留并与 preset 一次事务写入。旧 blue/violet/forest 自动补齐颜色，旧写入方只改非 custom 的 theme 时按该预设重新生成颜色。自定义缺失颜色、非法颜色、未来主题格式或正文/背景对比不足会拒绝写入，不覆盖原偏好。兼容缓存键为 `jiwei-desktop-appearance-v1`，权威记录仍在同一 workspace.json。

`data.preferences.modules` 为 `{ schemaVersion: 1, enabled: { today, courses, plans, tasks, "web-capture", "course-import" } }`，每项为布尔值。旧文件缺少此字段时六项默认开启，未知布尔开关原样保留，未来格式或非布尔值拒绝写入。兼容键为 `jiwei-desktop-modules-v1`。关闭不删除任何课表/事项/采集记录；教务导入是否可用还依赖 courses，父功能关闭只暂停依赖，不覆盖原开关值。JSON 导出、恢复、清缓存和整目录迁移沿用同一偏好字段。

主文件是权威存储。渲染层使用同步 Storage 适配器，经受限 preload IPC 交给主进程；校验成功、写临时文件、fsync、原子替换后才确认成功。localStorage 是兼容缓存，清空它不会清空已保存的 workspace.json。示例合并和网页草稿确认使用一次多键事务，避免任务与确认状态分开落盘。revision 拒绝过期快照写入；超出 32 MiB 或未来格式版本会报错并保留旧文件。

文件损坏时不静默重建空数据。先关闭应用、备份整个 data，再检查 workspace.previous.json 或 backups 中的副本；不要在应用运行时手工覆盖主文件。

## 事项（兼容原计划与待办集合）

两类事项统一包含 `schemaVersion: 1`、`id`、`kind`、`title`、`note`、`anchor`、`done`、`completedDates`、`phases`、`createdAt`、`updatedAt`；保留已有来源、证据和示例标记。编辑保留 id/createdAt。旧待办的 date 迁为截止日期，旧计划的 date 迁为全天安排，避免把执行日期误当最后期限。

| anchor.type | 时间语义 | 主要字段 |
| --- | --- | --- |
| floating | 无期限 | 无日期 |
| deadline | 最晚完成日期 | date、可选 time；没有时间时按当天 23:59 判断逾期 |
| allDay | 某日全天安排 | date |
| absolute | 有具体时段的事项 | 带 `+08:00` 的 start/end |
| range | 连续日期区间 | start/end；可选 startTime/endTime |
| weekly | 按周重复 | startDate、weekdays；可选 until、startTime/endTime |

当前 tasks/plans 均接受全部时间类型；kind 表示持久来源，不再限制时间语义。统一界面不搬动旧记录、不按标题合并；新建 floating/deadline 默认写 tasks，其余优先写 plans；旧单边开关下选仍开启的集合，编辑始终原地保存。考试以可选 eventType: "exam" 和 absolute 起止时间标识，不新增独立事件库。未升级的旧程序可能拒绝 tasks 中的时段/阶段事项，回退前保留原版备份。区间、重复和定时计划还可独立设置 `deadline: { date, time? }`，不把执行区间末尾强行当成硬期限。周重复以 completedDates 记录单次完成；完成一次不取消未来重复。

range 的 phases 是一级阶段数组：每项包含稳定 id、title、done、可选 startDate/endDate 和时间戳。阶段日期要么都留空跟随计划，要么完整填写且位于父区间；编辑/再次导入示例保留完成状态。父计划完成与阶段完成分别记录，不擅自级联覆盖。

## 导出和恢复

“导出业务数据”在 data/exports 生成与主文件相同格式的 JSON。恢复先校验并显示数量，取消不写入；确认前把现有主文件保存在 data/backups，再原子替换。兼容此前带 exportedAt/timetables/plans/tasks/webCaptures 的旧桌面导出，保留当时缺失的当前主题/开发者偏好。拒绝把 Web 备份当成桌面备份。

JSON 不包含 Cookie、profile 和原文文件。完整版本迁移以整个 data 文件夹为单位。新增功能应扩展版本化业务格式或在 data 内建立有说明的资源目录，不再另写散落的业务文件。

### 2026-10-18 日历偏好与群消息暂停

可选 `data.preferences.calendar` 为 `{ schemaVersion: 1, view: "month", filters: { plans: true, tasks: true, phases: true, completed: false } }`，view 支持 month/week/day。旧文件补默认值，兼容键 `jiwei-desktop-calendar-v1` 映射到同一偏好字段，随导出、恢复、清缓存和 data 搬迁保存。当前显示日期与事项选择不持久化，重开定位当天，避免停留在过期日期。没有新增独立事件库或日期数据目录。

日历从现有任务/计划派生展示记录，不存派生 ID。全天 range 结束日包含在内；有具体时间的 range/absolute 按结束时间不包含处理，上海时区 00:00 结束不重复绘制下一天。阶段日期、独立 deadline、weekly 的 completedDates 继续遵守原字段。待办可选截止时间仍使用 anchor.time，不变更模型版本。

modules 默认增加 calendar:true，旧 chat-monitor 布尔值原样保留；运行时 suspended 状态使群消息入口与接收始终不可用，不把旧 true 清成 false。chatMonitor 和 integrations/chat 资料不删除，历史原文随业务备份保留，密钥/缓冲仍只随整个 data 迁移。恢复不会重新启动接收。

### 2026-10-20 统一事项入口与精确时间

schemaVersion 仍为 1；保留两份集合及稳定 ID/createdAt/来源。引用及派生日历 ID 必须含 kind，不能假定 plans/tasks 的 id 跨集合唯一。考试改为其他时间类型时移除 exam 标记；同日时段必须结束晚于开始，旧跨日 absolute 在编辑时保留结束日及上海时区时刻。

模块与日历偏好仍使用原 plans/tasks 布尔字段。合并控件读取时不改旧单边值，主动操作后一次写两项；关闭不删除资料。anchor.time 或独立 deadline.time 只影响日历投影：变为带 dueTime 的 point，日历不保存假时长，视觉最小高度不改实际时刻。范围/重复时段、日末和跨午夜规则沿用原语义。

2026-10-20 选项精简：事件与考试共用 event 时间选项；旧 exam 调用及 eventType=exam 仍兼容，编辑为 event 时保留旧标记，改成非时段类型时才移除。没有清理或重编号旧考试记录。

## 2026-10-20 课次调整、阅读及课程文件移植

每张课表可选 adjustments: [{ id, courseId, originalDate, originalPeriodStart, originalPeriodEnd, action, target?, reason?, createdAt, updatedAt }]，action 为 move/cancel；move 的 target 为 {date,periodStart,periodEnd,location}。原日期必须是该课程的有效教学周/星期，原节次应与课程一致；调入日期在本学期、目标节次在现有作息内。同一原课次只一项调整，编辑保留其 id/createdAt；恢复删除这一项。修改课程/学期使引用失效时拒绝保存，删课程则同一事务清理对应调整。只在桌面课表内持久化，不引入第二份 Occurrence 库。

派生课次以 [courseId,originalDate] 为逻辑身份，source/target 为显示身份；调出 moved、停课 cancelled、正常/调入 normal。课表、今天、日历、ICS 使用同一纯投影。作息更新按节次重新计算时刻，减少节次需同时满足模板和调入目标；备份校验也拒绝悬空引用。旧文件缺 adjustments 按空读取，字段存在但损坏则拒绝，不能静默清空。

可选 preferences.reading = {schemaVersion:1,size:"standard"|"large",density:"compact"|"comfortable"}，旧文件补标准/紧凑；缓存键 jiwei-desktop-reading-v1 映射到同一权威工作区，随清缓存重开和 JSON 恢复保存。日历 filters 新增可选 courses:true，旧偏好默认显示课程；独立控制课程及事项，仍遵守模块关闭。

CSV/ICS 先保留原字段草稿和错误，确认时全批重验并原子保存，旧预览绑定完整课表快照。重复依据课程/教师/地点/星期/节次/等价周次，不将颜色作为新增依据；冲突提示不删除已有课程。CSV 是模板，ICS 按有效课次导出，JSON 保留调整历史。回退到不认识新字段的旧版前应保留原备份，旧版编辑模板可能导致新调整引用失效。

ICS 折行、UTC、转义与重复排除参照 [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.html)，实际支持范围见 [Desktop README](README.md)。不支持的时区/复杂系列/单次覆盖显式报错，不声称完整通用 iCalendar 实现。

## 2026-10-21 随记首版

外层 schemaVersion 仍为 1，增加可选 `data.journal = { schemaVersion: 1, entries: [], draft: null, parkedDrafts?: [] }`；兼容键 `jiwei-desktop-journal-v1` 映射到同一权威工作区。旧文件缺失时按空读取，未使用不强制新增；未知字段保留，损坏或未来子版本拒绝覆盖。

记录包含稳定 id、date（YYYY-MM-DD）、可选 title、body、kind、tags、revision、createdAt/updatedAt，以及可选 archivedAt/deletedAt/example。kind 新建使用 uncategorized（未分类）/observation（见闻）/feeling（感受）/idea（想法）/excerpt（摘录）/review（复盘）；仍接受旧 daily/reflection/experience，正文最长 100000 字符，最多 12 个标签、每项 40 字符。日期可补记，编辑保留原 id/createdAt；同名不合并。归档和回收站状态独立，恢复保留原归档状态；永久删除仅允许已经移入回收站的记录。

2026-10-21 命名更新：界面统一称「笔记」，快速入口「记一笔」。旧 daily 按见闻、reflection/experience 按复盘显示和筛选，不重写原 kind；读取、备份及仅编辑其他字段仍保留旧值。新建默认 uncategorized，分类不必填写。五种用途是内容性质，课程/项目关联仍待 N2，不把标签或归档状态当成用途。外层和 journal 子版本不变；早期开发版可能拒绝新用途，回退前保留完整备份。

draft 保存尚未提交内容，编辑已有记录携带 editId/baseRevision，修订冲突时拒绝覆盖。输入同步写入现有原子工作区文件后才提示已保存；失败不清空输入，切页/关闭/停用受守卫，应用退出需返回保存或明确放弃未保存内容。正在编辑的记录先完成或放弃草稿后再归档/删除。普通模式隐藏的示例草稿可存入 parkedDrafts，防止阻塞真实记录；切回开发者模式仍保留。示例读取及写入服务均检查开发者模式。

完整 JSON 导出/恢复、复制 data 及开发者清空前归档均包含正文、草稿和关闭模块数据。Markdown 导出供阅读，不包含完整恢复语义；首版尚无 Markdown 导入、附件、正文历史或对象/事项引用。公开 0.2.1 不了解随记，回退前保留当前完整备份，不用旧版编辑后覆盖新资料。

## 2026-10-22 笔记关联、提炼与执行安排

外层 workspace、objectView 和 journal 子版本仍为 1，增量字段按可选读取，不重写旧 ID、日期、创建时间或未知扩展。以下字段已在本地开发版实现，公开 0.2.1 不含它们；旧版可能拒绝或无法维护新增引用，降级前保留完整备份。

| 数据 | 字段与规则 |
| --- | --- |
| 笔记主归属 | objectView.links[].ref 可为 `{ collection: 'journalEntry', id }`，没有 containerId；仍是一来源一主归属，改归属/解除不改笔记正文，归档对象不完成事项 |
| 提炼草稿 | journal.actionDrafts 为可选数组，每条含稳定 id、entryId、entryRevision、原文 evidence（1—4000 字）、title、date（可空）、time（可空）、objectId（可空）、status(pending/confirmed) 及创建时间。确认后保存 ref(task/plan)、confirmedAt；正文修订不符时拒绝陈旧确认 |
| 事项来源 | 原 task/plan 可有 sourceRef(journalEntry/id)、sourceActionId、sourceTitle 与 evidence；原文依据是来源快照，不是另一份可编辑笔记。去重依据为笔记 ID + 提炼草稿 ID，不按标题合并 |
| 执行安排 | 原 task/plan 可有 executionSlots 数组，最多 100 段。元素 id、start、end、可选 label（最多 160 字）、createdAt/updatedAt；时间使用带 +08:00 或 Z 的分钟精度 ISO 字符串，显示统一北京时间。结束晚于开始，编号不可重复；新建/编辑保留原事项与已有时段身份。2026-10-24 增加阶段可选 phaseId、重复必填 occurrenceDate，见下文 |

执行时段支持普通、区间/阶段与每周重复事项。阶段可选 phaseId，必须指向同一事项现有阶段，时段日期在阶段或父计划范围内；移除阶段时必须解除对应时段引用。重复时段必须指定 occurrenceDate，且该原定日期符合开始/结束/星期规则；执行日期可另选，完成操作仍作用于原定日期。本次时段不自动扩展到其他重复日期；修改整组规则导致原定日期失效时拒绝保存，要求先核对时段。完成阶段隐藏其时段，不改变父事项完成状态。

截止保留在原 anchor/deadline；改某段不改截止、增加某段不增加事项，时间过去不自动完成。今天查询以集合 + ID 去重，显示当日未完成的执行时段；日历按时段 ID 派生 execution 记录，与截止点独立，重复条目额外带原 occurrenceDate。午夜 00:00 结束不占用次日。

### 2026-10-24 事情上下文与具体课次来源

task/plan 新增可选 goal、completionCriteria 字符串，各最多 4000 字；objectView.objects 新增可选 completionCriteria，purpose 沿用目标与背景。字段缺失按空展示，不重建 ID，不复制正文或完成状态。

事项可选 courseOrigin = { tableId, courseId, originalDate, title }，原日期使用 YYYY-MM-DD，三项字符串非空且最长 200 字。新建时通过 courses 提供者核对具体课次真实存在且当前可见，和事项/归属同次原子保存；示例来源继承示例标记。编辑保留来源快照；课程调停课或移除后返回 found/changed/missing/hidden/disabled/unavailable 等状态，不将新同名课程当成原来源。恢复时允许已移除的外部来源保留快照，内部阶段引用仍必须有效。

外层 workspace schemaVersion 与 item schemaVersion 保持 1，迁移包仍为 packageVersion 1。旧记录无需填写新增字段；新复杂时段在旧 0.3.0 中不受支持，旧校验器会拒绝该组合，不能保证降级恢复。升级/回退先保留完整 data，勿用旧版覆盖新资料。统一查找即时读取公开服务，不新增全文索引或额外数据文件。

笔记提供者准备归属引用；确认提炼时由事项提供者一次提交事项、对象关系与 journal 确认状态，提交失败不产生半条关系或额外事项，pending 草稿保留。取消只保留草稿，不创建事项；重复确认返回原引用，若原事项后来删除则提示缺失，不自动重建。原笔记删除/关闭后保留已创建事项及证据，打开来源明确提示不可用；永久删除原笔记会移除其未确认提炼草稿，已确认来源记录仍保留。模块关闭、完整 JSON、复制 data、恢复前备份和清空前归档均保留新增数据，Markdown 仍只用于阅读导出。

### 2026-10-30 对象内笔记草稿与今天完成

工作区与笔记schemaVersion仍为1。新笔记草稿可选pendingObjectId（非空字符串，最长200字符，仅新建草稿可用），记录发起对象，不提前生成正式引用；自动保存、关闭重开及备份保留该字段。保存笔记时重新检查对象可见性，笔记和journalEntry引用同次事务提交，再去掉pendingObjectId；失败保留草稿，关闭对象功能时可继续存草稿，恢复后再发布。示例对象生成的草稿/笔记继承example标记。已有其他草稿不自动改变归属；旧版本不识别该语义，回退前先保存为正式笔记或保留完整data副本。

今天页完成直接修改原事项：普通事项沿用done，重复事项沿用completedDates，改期时按执行安排的occurrenceDate；同一天投入多个原定日期时分别完成，不创建新记录、不改变截止或对象关系。
