# 几微 · 参赛前端 Demo

本目录用于阿里天池高校创造力黑客松的 StudyHack 交付。它是独立的前端演示，与正式 `apps/web/` Web/PWA、`apps/mobile/` Android 和 `apps/desktop/` 桌面应用分开开发和交付。[赛事档案](../../showcases/2026-11-20_StudyHack参赛文档/README.md)

| 路径 | 用途 |
| --- | --- |
| `jeeweave/workbench/` | 当前参赛工作台，构建到 `/`。`index.html` 管页面结构，`css/` 管样式，`js/app.js` 接线，`js/core.js`、`js/command-core.js`、`js/exam-plan.js` 承担各自的独立逻辑，`js/seed.js` 提供示例数据。 |
| `jeeweave/concept/` | 旧版概念页，构建到 `/classic/`，供对照和回退。 |
| `jeeweave/demo/` | 设计说明页面，发布在 `/about/`。 |
| `jeeweave/teacher/` | 教师体验页，构建到 `/teacher/`。包含虚构调课、命令与表单双向编辑、组件开关和经验清单的操作示例。 |
| `jeeweave/tests/` | 当前工作台、旧概念页和历史原型的测试。按下文选择入口。 |
| `jeeweave/archive/` | [未纳入发布的原型和试验](archive/README.md)。 |
| `jeeweave/dist/` | 本地静态构建产物。构建会重建此目录，由 Git 忽略。 |

## 教师体验展示

[教师体验页](https://jeeweave-teaching-review.tangyjellyfish8.chatgpt.site)供老师直接体验。仓库内的[单文件 HTML](teacher/几微-教师体验.html)也可直接发送，双击离线打开。体验覆盖虚构调课、组件开关、命令与表单双向编辑以及 Skill 计划应用。助手输出采用预设示意，Skill 和插件安装均为可操作原型。页面另提供电脑与手机浏览器可打开的[完整公开 Demo](https://jeeweave-jvcwncypndb.qoder.zone/?experience=1)，简述营收设想和多端互通方向。

## 本地开发与检查

「设置 → 套餐与铢 → 查看订阅套餐」进入工作台内的订阅页（`#plans`）。拟定月费为免费 ¥0、标准 ¥9.90、增强 ¥19.90。模拟订单实扣 ¥0，首次模拟开通发放 300 铢，标准升增强沿用余额。官方 AI、云存储和按月发铢列为拟定权益。社区可搜索 12 个模板的名称、简介和步骤，获取后可直接预览应用。组会汇报、报名材料和参赛自查可按截止日向前排期。

访客可以直接浏览参赛工作台的只读示例，尝试写入时进入注册或登录。普通工作区按账户保存在本机浏览器，新账号从空工作区开始，今天和日历使用本地日期。可通过「体验示例」进入独立工作区，重新体验时重置。「社区」提供插件、模板、已获取筛选和关键字搜索，条目展示示例下载量、点赞量、价格与预览，兑换前可核对扣除和剩余余额。「套餐与铢」在登录后显示账户权益和余额。「工作区与数据」管理当前浏览器名称及备份和恢复。报名与作品要求见[支付宝官方活动页](https://aipay.alipay.com/community/events/payathon-2026)和[联合主办方提交指南](https://study.watcha.cn/aichashou/payathon)。

在仓库根运行 `pnpm site:build` 后运行 `pnpm site:preview`，打开终端显示的本机地址。当前与旧版参赛截图随构建合并到 `/shots/`，本机 Qoder Sites 发布绑定由 Git 忽略。

对象详情使用工作区同步事务删除对象、阶段进度和各记录中的对象引用。事项、课程、资料等记录保留。写入失败整体回滚，成功后刷新对象索引和视图，并提供撤销。保存及备份的 `objectsComplete` 表示对象表已完整，读取时按原表恢复。示例工作区旧档仍兼容默认对象。个人旧档自动清理未改动且无记录引用的示例对象，保留已编辑对象和现有记录关联。

顶栏全局搜索统一查找事项、收件、随记、对象、附件、联系人、物品、费用、课程、考试和办事模板。附件仍可在列表按格式筛选。

按 `/` 打开命令面板。事项、收件、随记、账目、联系人和物品的 `new` 命令默认预填表单后确认保存，加 `-d`（`--direct`）则校验后立即保存。`/items.update` 可一次改资料、截止和执行时段。功能管理用 `/plugins.find`、`/plugins.update`，社区用 `/community.find`、`/community.open`、`/community.update`、`/community.apply`。`/help` 显示长参数与缩写。打开「设置 → 偏好 → 开发者模式」可查看操作与命令弹窗，并在已接线的编辑表单中预览命令。

旗标直接写在命令中即可。事项可用 `-f` 完成、`-z` 恢复未完成，查找事项可用 `-h` 仅查待完成作业。功能管理用 `-e` 开启、`-x` 关闭、`-g` 下载、`-r` 移除。社区用 `-l` 点赞、`-u` 取消点赞、`-g` 获取。新建命令的日期缩写为 `-j`，截止日期仍为 `-u`。

事项页面用 `/view.items`，旧 `/view.tasks` 仍可使用。模板、对象、课程、考试、文献及附件均有 `.new` 和 `.find`。例如 `/templates.new -n "交接清单" -s "核对物品\n确认归还时间"` 会预填模板表单，加 `-d` 可直接保存。`/files.new` 打开文件选择器，带 `-n` 可填写附件索引。`/calendar.find -d 日期` 查指定日期，`/review.find -s week` 查本周复盘，`/inbox.find -s email` 查邮件。番茄钟只查询当前计时状态。

| 要检查的范围 | 入口 |
| --- | --- |
| 当前工作台的样式静态检查（约 0.2 秒，零依赖） | `pnpm site:check:css`。查跨表同条件覆盖、同文件重复声明、字号 < 11px、内联布局样式、媒体查询外置、未定义变量。基线文件 `tests/workbench-css-baseline.json` 只允许缩小。 |
| 当前工作台的命令和备考逻辑 | `pnpm site:test` |
| 当前工作台命令或备考专项交互 | `node apps/demo/tests/command-host-ui.cjs` 或 `node apps/demo/tests/exam-plan-ui.cjs` |
| 当前工作台快速录入、抽屉和窄屏筛选 | `node apps/demo/tests/mobile-polish-ui.cjs` |
| 参赛构建的完整工作台交互 | `pnpm site:test:ui`。自动构建、预览、运行 Electron 自测，在子进程退出后清理本轮测试资料。 |
| 只跑完整自测的某几段 | `pnpm site:test:ui:only A,D`。分段名为 `A B C D H4 E F G H H2 H3 J K L I`；跨段依赖用 `--with=C` 显式补。 |
| 旧版概念页 | `workbench-commands.test.cjs`、`workbench-command-ui.cjs`、`local-workspace-ui.cjs` 等。以脚本实际载入的页面为准。 |
| 历史原型 | `demo-review.test.mjs`、`review-ui.cjs`、`systems-ui.cjs`。 |

### 评委 AI 体验

从「设置 → 帮助与版本 → 新手教程」进入，或使用参赛工作台地址加 `?tutorial=ai` 直达 AI 一节。访客与已登录用户均可查看一条固定通知和整理结果，不请求模型、不扣次，也不写入工作区。点「体验真实 AI」后走账户与助手入口，新注册普通账号可先到「设置 → 套餐与铢」领取赠礼。

「今天 → 体验示例」加载后直接打开可独立操作的示例工作区。可以打开英语课群示例通知，也可选择「按步骤练习」。顶栏「退出体验」返回正常工作台。已注册的账号可以在「设置 → 数据管理 → 导入示例」确认添加虚构课程、事项、收件和项目资料。导入追加记录，保留已有资料和学期设置。同一工作区完成一次导入后显示「已导入」。

### 本机账户

在「设置 → 账号」或首次写入时注册或登录。只有指定账户登录后才会在偏好看到开发者模式。预览服务校验会话，当前标签页刷新可恢复登录。退出后回到访客示例，切换账号时重新加载对应工作区。同账号同时只允许一个窗口编辑，其他窗口可查看。关闭编辑窗口后，在其他窗口重新加载可继续。未取得编辑锁或本机快照已经变化时，旧窗口的保存会被拒绝，表单输入可先复制。支持浏览器 Web Locks 才可编辑个人工作区。

新注册的普通账号在「设置 → 套餐与铢」点击「领取赠礼」后到账 10 次官方 AI 免费整理和 100 铢，并显示一次到账弹窗。旧版已发放的权益继续可用。先用赠送次数，再按现有顺序用月卡及另购次数。服务端校验有效草稿后按提交操作记一次，失败与纯澄清不扣赠送次数。社区模板兑换优先使用足额的赠礼铢，其他购买沿用本机余额。两种铢余额分别扣减。「套餐与铢」查看赠礼与消费明细。

工作台使用已登录会话调用现有同源接口。`POST /__jeeweave/watcha/welcome` 返回 `{ welcome: { calls, balance, entries, acquired } | null, claimable, modelReady }`。`POST /__jeeweave/watcha/claim` 以账号为单位持久化领取，返回同一权益结构与 `claimed`，仅首次落盘返回 `true`。`POST /__jeeweave/watcha/redeem` 只接收目录模板 `id`，按服务端目录计价，原子落盘余额、消费明细和模板权益，再返回新的 `welcome`。其中 `modelReady` 反映服务端是否配置官方模型，独立于账号赠礼与会员状态。重复兑换同一模板复用已生效结果，余额不足返回 409。`POST /__jeeweave/watcha/draft` 继续使用原操作 ID 去重，赠礼扣减成功时返回 `freeRemaining`。账号文件和权益目录应一并持久化和备份，正式服务沿用单实例写入方式。

普通账户保存在 Git 忽略的 `jeeweave/accounts.local/`，使用 scrypt 加盐摘要。预览启动时读取 `jeeweave/internal-account.local` 校验指定账户。工作区只在登录后读写，存储键由预览服务返回的稳定账户 ID 决定。原工作区键保留供手动迁移。公开静态站提供只读示例，正式后端对接后才提供公开账户和支付服务。

### 事项与助手草稿

事项名称是唯一必填项。截止日期、截止钟点、安排日期、起止时间、时间说明及备注分别保存。没有截止和安排日期的未完成事项出现在「待安排」。手工新建、快捷录入、命令和助手草稿都可先保存只有名称的事项；助手确认时同时保留原文。浏览器专项检查使用 `node apps/demo/tests/run-selftest.mjs O`。

普通工作台的助手把本轮输入、可用命令定义和最近的记录引用交给远程 API。模型返回结构化命令、查找条件或澄清问题。工作台本地执行查找，以真实 ID 生成命令预览，确认后逐项提交。只读查询和候选筛选不会上传工作区；一批写入中途失败时，显示已完成数量并停止后续操作。用户可继续修改当前页内最近一批草稿或已确认记录。独立体验页保留教学流程。

### 爱猹收沙箱

在[爱猹收控制台](https://pay.watcha.cn/console)找到或创建几微应用。在沙箱商品目录配置「AI 整理次数包」，选额度模式和次数单位。启用后，在商品详情查到权益 ID，在开发者页生成同一沙箱应用的服务端 Key。首次开通流程见[官方接入指引](https://pay.watcha.cn/agent.md)。

启动本机预览前，在运行预览的终端注入以下环境变量。只用沙箱商品和 Key。

| 环境变量 | 来源 |
| --- | --- |
| `JEEWEAVE_WATCHA_SANDBOX_ENTITLEMENT_ID` | 商品详情中的沙箱权益 ID，以 `ent_` 开头 |
| `JEEWEAVE_WATCHA_SANDBOX_KEY` | 同一沙箱应用的服务端 API Key |
| `JEEWEAVE_MEMBER_DEEPSEEK_KEY` | 几微服务端使用的 DeepSeek API Key |

也可以在 Git 忽略的 `jeeweave/watcha-sandbox.local` 中保存沙箱配置。指定商品的应用、商品和权益 ID 已核对并写入本机配置。只需在配置中填 `key` 和 `modelKey`，然后重启本机预览。应用、商品和档位见[几微沙箱商品页](https://pay.watcha.cn/console/applications/app_01m92sfqafnxvfdbat4x2jbxsp/skus/sku_01m92sh0h8xtv3km1sc1aa7dwh?tab=sandbox)，Key 从[几微应用 API Key 管理](https://pay.watcha.cn/console/applications/app_01m92sfqafnxvfdbat4x2jbxsp/developers)的沙箱环境获取。

登录几微后，打开「设置 → 套餐与铢 → AI 整理次数包」。查询次数、打开爱猹收提供的沙箱购买入口，完成模拟购买后回到同一账户重新查询。右上角、侧栏、功能全貌、套餐与铢及模型配置打开同一个助手，有可用 AI 次数时会自动识别。提交原文后核对命令预览和剩余次数。服务端在模型返回有效命令计划后扣减一次，格式错误、未知参数与只返回澄清问题时不扣减。查找和选择候选在工作台完成，无需再次请求模型。确认预览后才写入工作区。

同一整理请求遇到扣减超时需按原输入重试。服务端使用相同扣减键并记录已准备或已交付的草稿，记录目录为 Git 忽略的 `jeeweave/watcha-operations.local/`。密钥保存在运行环境，购买链接不会写入存档。沙箱权益与社区铢、模拟会员各自使用独立余额。

`pnpm site:test:watcha` 需要可访问本机回环网段，使用隔离目录和本地上游替身验证账户、权益、扣减及重试。真实沙箱验收需使用平台商品和同一测试账户完成模拟购买、查权益并实际消耗次数。

标准、增强在 `jeeweave/watcha-sandbox.local` 的 `plans.standard` 和 `plans.enhanced` 配置，各提供月卡的 `entitlementId`。沙箱界面提供标准月卡购买入口，标准本期 150 次，已有增强权益本期 400 次，以爱猹收返回的起止时间为准。会员次数耗尽后可使用已配置的另购次数包。公开静态站没有账户和支付服务。

### 爱猹收正式标准月卡

参赛工作台后端通过同源接口为已登录账户查询权益和生成 AI 草稿。标准月卡映射为 `sku_01m97pxsczhbrf51tcgqpaz070` → `ent_01m97pxsczxzgvks3gjc3k0n08`，权益类型为时长。购买入口来自爱猹收对当前账户的查询结果，付款返回后刷新同一个账号的权益。以服务端账号 ID 和权益起始时间识别同一期，AI 草稿通过校验且服务端再次确认有效期后提交一次扣减。正式站的月卡铢、签到铢、注册赠礼铢和模板兑换共用账号钱包。

同源 `POST /__jeeweave/watcha/plans` 为可购标准套餐同时返回 `offers.standard` 和可选 `offerQrCodes.standard`。电脑可显示爱猹收返回的 HTTPS 二维码；仅返回支付宝 App 唤起链接时，可用手机登录同一账号继续。回到页面或点击「刷新会员权益」都会向服务端重新查询。二维码和购买链接随当前会话的报价加载。

「官方 AI」使用服务端配置的模型与当前账号的可用权益。「自己配置」支持 DeepSeek、OpenAI 个人 API Key 和自有 HTTPS 网关。正式站的同源 `POST /__jeeweave/model` 需要登录会话，按选定服务商转发到固定上游。个人 Key 仅存于当前页面会话，切换模型保留同会话 Key，退出、换号或重新加载后需重新输入。个人调用由所选上游结算，使用个人配置不会调用会员扣减接口。

正式环境运行 `node apps/server/live.mjs`，部署需带工作台源码中的服务端模块、其业务依赖和 `pnpm site:build` 生成的 `dist/`。Nginx 把工作台根路径及 `/__jeeweave/` 请求反向代理到 Node 回环端口，传入对外域名的 Host，保留 Origin，登录及注册路径按来源 IP 限速。入口页面由 Node 添加服务标记，单独把 `dist/index.html` 交给 Nginx 静态托管会显示静态站状态。当前账户和 AI 消耗记录使用持久卷，运行单进程并定期备份。重启后已有账号可重新登录，原会话会失效。

正式站的 `plans` 还返回服务器时间和钱包摘要。加载和查询失败各有状态，「免费套餐」仅用于查完后没有有效月卡的用户。钱包与用量落在持久卷下的 `account-state.sqlite`。同源 `POST /__jeeweave/watcha/wallet` 读取钱包，`checkin` 按北京时间发放签到铢，`redeem` 接收模板 ID 并按服务端定价在同一个事务中记账和发放。月卡按服务端确认的会员期仅发放一次。旧服务端赠礼、兑换与 AI 用量首次读取时从原 JSON 导入，新写入提交到 SQLite。旧浏览器铢明细保留在工作区和备份里，未自动折算到可用余额。

「设置 → 数据管理 → 跨设备同步」默认关闭，在每个参与的浏览器分别开启。同源 `POST /__jeeweave/workspace` 由会话决定账号，接收 `{ action: "read" }`，或 `{ action: "write", version, workspace }`。版本匹配时才提交，冲突返回 HTTP 409 和最新快照。客户端按共同版本合并互不冲突的变更；同一记录冲突时展示两端内容，确认后重试。关闭只停止本机同步。数据范围包括工作区业务记录和附件索引，钱包、模型配置和会话不随工作区上传。单次请求上限约 2 MB。

升级需同时带上 `account-state.mjs` 和 `workbench/js/workspace-sync.js`。继续使用原服务端持久卷和单进程，将账号资料、旧权益文件和 SQLite 文件一并备份。原版本只识别旧文件，回退前应保留新数据库中的余额、用量和同步数据。

| 服务端变量 | 设置 |
| --- | --- |
| `JEEWEAVE_PUBLIC_ORIGIN` | 正式站点 HTTPS 源，例如 `https://app.example.com`，末尾不加斜杠 |
| `JEEWEAVE_PORT` | Node 回环端口，默认 8788 |
| `JEEWEAVE_DATA_DIR` | 服务进程可读写的持久卷绝对路径，放在静态目录之外 |
| `JEEWEAVE_WATCHA_LIVE_KEY` | 指定商品所属应用的正式服务端 API Key |
| `JEEWEAVE_MEMBER_DEEPSEEK_KEY` | 官方 AI 的服务端 Key |
| `JEEWEAVE_ADMIN_PASSWORD_HASH` | 管理员 `13@7891.com` 的 scrypt 盐和 32 字节摘要，格式为 `32 位十六进制盐:64 位十六进制摘要` |

在部署终端设置管理员密码时，可通过以下命令从不回显的终端输入生成摘要。把输出存进服务端秘密配置。

```bash
read -rsp '管理员密码: ' admin_password
printf '%s' "$admin_password" | node -e "const f=require('node:fs'),c=require('node:crypto'),s=c.randomBytes(16).toString('hex');const p=f.readFileSync(0,'utf8');if(p.length<16||p.length>128)throw Error('使用 16–128 位密码');console.log(s+':'+c.scryptSync(p,s,32).toString('hex'))"
unset admin_password
```

管理员邮箱保留给服务端预置账号。管理员登录后使用个人工作区，可使用无限铢和官方 AI。示例可以从独立体验打开。普通账号使用注册赠礼、爱猹收权益及服务端扣减记录取得 AI 额度。

检查商品时，在部署者的临时环境中安全注入爱猹收 Agent 凭证 `JEEWEAVE_WATCHA_AGENT_TOKEN`，运行 `node apps/server/live.mjs --verify-sku`。此命令只读取商品映射、开通状态、支付宝渠道状态、定价和时长类型，不变更平台。凭证来自[爱猹收账号页](https://pay.watcha.cn/console/account)。服务器只需要正式服务端 Key。运行后用普通账户核对返回的 ¥9.90 档位，再由获授权的测试买家完成交易，查看商户账单并以同一账号刷新月卡。商品限额以平台实际支付提示为准。

#### ECS 部署步骤

##### 已上线站点升级到最新版

以下步骤适用于正在运行 `jeeweave-live`、使用宿主机 Nginx 和 `/var/lib/jeeweave` 持久卷的站点。若现有容器使用其他目录，先用 `docker inspect --format '{{json .Mounts}}' jeeweave-live` 核对，再沿用其挂载位置。保留现有 `/etc/jeeweave/live.env` 和公网域名。

在开发电脑的仓库根目录打开 PowerShell，构建并制作上传包。归档仅包含运行文件和静态产物。

```powershell
node scripts/build-site.mjs
if ($LASTEXITCODE -ne 0) { throw '前端构建失败' }
$version = 'v20261209-43faa3cf'
$name = "jeeweave-live-$version.tar.gz"
$releaseDirectory = New-Item -ItemType Directory -Path release -Force
$archive = Join-Path $releaseDirectory.FullName $name
tar.exe -czf $archive apps/server/preview.mjs apps/server/live.mjs apps/server/local-accounts.mjs apps/server/watcha-pay.mjs apps/server/account-state.mjs apps/server/http-json.mjs apps/demo/dist apps/demo/workbench/js/assistant-plan.js apps/demo/workbench/js/command-core.js apps/demo/workbench/js/membership-policy.js apps/demo/workbench/js/workspace-sync.js apps/demo/workbench/js/app/views/community.js
if ($LASTEXITCODE -ne 0) { throw '部署包生成失败' }
$hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$archive.sha256" -Encoding ascii -Value "$hash  $name"
```

把归档与同名 `.sha256` 上传到服务器的 `/root`。在服务器以 root 执行。先解包并校验，再停止旧服务、备份持久卷。新容器继续使用现有配置与数据，旧容器保留作回退。

```bash
set -eu
VERSION=v20261209-43faa3cf
BUNDLE=jeeweave-live-$VERSION.tar.gz
RELEASE=/opt/jeeweave/releases/$VERSION
STAMP=$(date +%Y%m%d-%H%M%S)
cd /root
sha256sum -c "$BUNDLE.sha256"
install -d -m 0755 "$RELEASE"
tar -xzf "$BUNDLE" -C "$RELEASE"
grep -q "$VERSION" "$RELEASE/apps/demo/dist/index.html"
docker stop --timeout 90 jeeweave-live
(umask 077; tar -czf "/root/jeeweave-data-$STAMP.tar.gz" -C /var/lib jeeweave)
docker rename jeeweave-live "jeeweave-live-previous-$STAMP"
docker run -d --name jeeweave-live --restart unless-stopped \
  --network host --read-only --user 1000:1000 \
  --env-file /etc/jeeweave/live.env \
  --mount "type=bind,source=$RELEASE,target=/app,readonly" \
  --mount type=bind,source=/var/lib/jeeweave,target=/data \
  node:24-bookworm-slim node /app/apps/server/live.mjs
docker logs --tail 30 jeeweave-live
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:8788/ |
  grep -oE "data-service=\"live\"|$VERSION" | sort -u
```

为支持接近 2 MB 的工作区请求，可在现有 HTTPS `server` 块中加入以下规则，沿用其 `Host` 和 `Origin` 代理头。已有对应规则时只调整大小限制和代理目的地。执行 `nginx -t && systemctl reload nginx` 后，通过公网域名确认同一个版本号。[NGINX 请求体大小限制](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size)

```nginx
location = /__jeeweave/workspace {
    client_max_body_size 2m;
    proxy_pass http://127.0.0.1:8788;
}
```

用已有会员账号在两台设备重新登录，核对套餐、有效期、铢余额和 AI 次数；用测试工作区验证手动开启同步与核对冲突。若启动失败，停止新容器并改名，再启动原先的 `jeeweave-live-previous-<时间戳>` 容器。旧版不会读取 SQLite 中的新账本和工作区。已开始写入新版权益时，优先修复新版运行问题，保留当前持久卷和升级前备份，避免两版分别记账。[Docker 绑定挂载](https://docs.docker.com/engine/storage/bind-mounts/)

##### 首次部署与历史安装示例

以下以 Linux ECS、Docker 和宿主机 Nginx 为例。命令在 ECS 的 Workbench 终端以 root 执行。将 `app.example.com` 全部替换为实际域名。杭州节点对外开放前，先完成适用的 ICP 手续、域名 A 记录和有效 HTTPS 证书。ECS 安全组对访问者开放 TCP 80、443，Node 的 8788 仅监听回环。已有 443 网站时，把代理配置并入该域名的服务块。[备案流程](https://help.aliyun.com/zh/icp-filing/basic-icp-service/user-guide/icp-filing-application-overview) · [安全组](https://help.aliyun.com/zh/ecs/user-guide/start-using-security-groups) · [Nginx 证书部署](https://help.aliyun.com/zh/ssl-certificate/install-ssl-certificates-on-nginx-servers-or-tengine-servers)

**1. 上传并校验**

通过 Workbench 的「文件 → 打开新文件树」将 `jeeweave-live-v20261207-c570e098.tar.gz` 和同名 `.sha256` 文件上传到 `/root`。包内已构建前端并附带 Node 运行模块。ECS 直接解压即可运行。[Workbench 上传](https://help.aliyun.com/zh/ecs/user-guide/use-workbench-to-upload-a-file-to-a-linux-instance)

```bash
cd /root
BUNDLE=jeeweave-live-v20261207-c570e098.tar.gz
RELEASE=/opt/jeeweave/releases/v20261207-c570e098
sha256sum -c "$BUNDLE.sha256" &&
  install -d -m 0755 "$RELEASE" &&
  tar -xzf "$BUNDLE" -C "$RELEASE"
ls -l "$RELEASE/apps/server/live.mjs" "$RELEASE/apps/demo/dist/index.html"
```

**2. 在服务器上配置**

确认 `docker version` 正常。新建 `/etc/jeeweave/live.env` 时先限制权限。已有该文件时用编辑器核对现有配置即可。

```bash
install -d -m 0700 /etc/jeeweave
install -d -m 0700 -o 1000 -g 1000 /var/lib/jeeweave
(umask 077; touch /etc/jeeweave/live.env)
vi /etc/jeeweave/live.env
```

```dotenv
JEEWEAVE_PUBLIC_ORIGIN=https://app.example.com
JEEWEAVE_DATA_DIR=/data
JEEWEAVE_PORT=8788
JEEWEAVE_WATCHA_LIVE_KEY=填写该应用的正式服务端Key
JEEWEAVE_MEMBER_DEEPSEEK_KEY=填写DeepSeek服务端Key
JEEWEAVE_ADMIN_PASSWORD_HASH=填写scrypt盐和摘要
```

如宿主机未安装 Node，可使用同一个 Docker 镜像生成管理员密码摘要。命令仅输出摘要。将输出写入上面的 `JEEWEAVE_ADMIN_PASSWORD_HASH`。

```bash
read -rsp '管理员密码: ' admin_password
printf '\n'
printf '%s' "$admin_password" | docker run --rm -i node:24-bookworm-slim node -e 'const f=require("node:fs"), c=require("node:crypto"), s=c.randomBytes(16).toString("hex"), p=f.readFileSync(0,"utf8"); if(p.length<16||p.length>128) throw Error("请使用 16–128 位密码"); console.log(s+":"+c.scryptSync(p,s,32).toString("hex"))'
unset admin_password
```

**3. 启动正式工作台**

首次运行用下列命令。若 `jeeweave-live` 已存在，先执行后面的升级与回退步骤。源文件以只读方式挂载，正式账号和 AI 消耗记录写入宿主机的 `/var/lib/jeeweave`。[Docker 运行参数](https://docs.docker.com/reference/cli/docker/container/run/) · [Linux host 网络](https://docs.docker.com/engine/network/drivers/host/)

```bash
RELEASE=/opt/jeeweave/releases/v20261207-c570e098
docker pull node:24-bookworm-slim
docker run -d --name jeeweave-live --restart unless-stopped \
  --network host --read-only --user 1000:1000 \
  --env-file /etc/jeeweave/live.env \
  --mount "type=bind,source=$RELEASE,target=/app,readonly" \
  --mount type=bind,source=/var/lib/jeeweave,target=/data \
  node:24-bookworm-slim node /app/apps/server/live.mjs
docker logs --tail 30 jeeweave-live
curl -fsS http://127.0.0.1:8788/ | grep -oE 'data-service="live"|v20261207-c570e098'
```

日志应显示 `live workbench listening on loopback port 8788`，本机页面应返回 `data-service="live"` 和构建号。服务器此时可以先做本机检查。对外的 Nginx 和真实支付等 HTTPS 就绪后再接。

**4. 让 Nginx 代理正式站**

先用 `nginx -v` 和 `docker ps` 确认入口。如果 Nginx 是宿主机服务，确认 `nginx -T` 显示在 `http` 块中载入 `/etc/nginx/conf.d/*.conf`，再将下例保存为 `/etc/nginx/conf.d/jeeweave.conf`。如果当前 Nginx 在 Docker 默认桥接网络，容器里的 `127.0.0.1` 指向容器自身。先安排宿主机 Nginx 接管 80、443 或将代理容器迁到 Linux host 网络，随后用相同代理配置。切换前保留原容器和代理配置，以便回退。[Nginx 反代](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) · [Nginx 请求限速](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html)

```nginx
limit_req_zone $binary_remote_addr zone=jeeweave_auth:10m rate=6r/m;

server {
    listen 80;
    server_name app.example.com;
    return 301 https://app.example.com$request_uri;
}

server {
    listen 443 ssl;
    server_name app.example.com;
    ssl_certificate     /etc/nginx/certs/jeeweave-fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/jeeweave.key;
    ssl_protocols TLSv1.2 TLSv1.3;

    proxy_set_header Host $host;
    proxy_set_header Origin $http_origin;
    proxy_read_timeout 90s;

    location ~ ^/__jeeweave/accounts/(login|register)$ {
        limit_req zone=jeeweave_auth burst=8 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:8788;
    }

    location / {
        proxy_pass http://127.0.0.1:8788;
    }
}
```

证书和私钥路径改为实际位置。在宿主机执行以下命令，随后用手机流量打开网站，确认公网 DNS 和证书正常。

```bash
nginx -t && systemctl reload nginx
curl -fsS --resolve app.example.com:443:127.0.0.1 https://app.example.com/ |
  grep -oE 'data-service="live"|v20261207-c570e098'
```

**5. 验收真实订单**

在爱猹收正式环境给几微应用填实际公网 HTTPS 地址，核对 ¥9.90 商品处于可售状态。用普通几微账号进入「订阅套餐」，确认跳出的支付宝商品和金额正确。由获授权测试买家付款后，在支付宝商户侧核对交易号、金额和到账状态。回到同一个几微账号点「刷新会员权益」，检查 150 次 AI 和当前浏览器的 150 铢。用赠送次数已经用完的普通账号做一次有效整理，确认月卡额度变为 149。最后以管理员 `13@7891.com` 登录，确认无需付款即可查看示例工作区并使用无限铢和官方 AI。[爱猹收正式验证](https://pay.watcha.cn/agent.md#65-生产验证)

**升级与回退**

新包解压到新的版本目录。停止现有 `jeeweave-live` 后备份 `/var/lib/jeeweave`，将旧容器改名为唯一的回退名，例如 `jeeweave-live-previous`。按步骤 3 用新的 `RELEASE` 启动并验收，继续挂载原数据目录。发布异常时先停止并改名新容器，再启动先前的容器。两个版本使用同一个回环端口和数据目录，依次运行。浏览器里的事项、模板和铢另用工作台导出备份。

### 浏览器内助手

社区点赞在下载、领取或兑换成功后开放。模型设置可选择个人 DeepSeek 或 GPT，本地预览通过同源转发发送请求。Key 仅保存在当前页面内存，既有备份不包含 Key。公开静态部署可使用用户提供的 HTTPS Chat Completions 网关，由网关保管服务商密钥。数据管理支持把 JSON 写入用户选择的云盘同步目录，实时选项在页面打开时更新该备份，由云盘客户端上传。

功能全貌提供完整目录。功能管理按同一安装状态显示可切换的内置项和已下载插件，支持启停与移除。从社区获取或重新获取可选插件，使用「恢复默认」恢复被旧存档移除的内置项。

「设置 → 模型配置」只提供「官方 AI」和「自己配置」。前者使用当前账号的 AI 权益，后者可选 DeepSeek 或 OpenAI 并填写个人 API 配置。独立体验继续兼容旧的浏览器模型设置。公开静态部署不提供账户、购买或官方 AI 权益服务。

独立体验页的本机模型按需启动 Web Worker。Transformers.js 运行库随静态站点构建，Qwen3-0.6B-ONNX q4f16 的固定版本默认按所选来源下载。首次下载权重约 570 MB，需要 WebGPU 半精度支持。需要启动模型时，用户须先同意所选下载源。输入、模型生成和草稿处理均在浏览器内完成。

「设置 → 数据管理」支持 iCloud Drive、百度网盘、OneDrive 或其他同步文件夹。重新打开页面后需重新选择备份文件。不支持文件选择器的浏览器可导出 JSON，再从网盘客户端或网页版上传。恢复仍通过工作台的备份导入执行。

模型接收原文或单条草稿的名称改写指令，返回待核对的文本。原文有明确分隔时，页面先按分隔逐段提供给模型；可确定的日期和起止时间从原文读取。确认保存时才把原文和事项一起提交到工作台 v1 存档。提交失败保留草稿，撤销走现有撤销栈。关闭助手会停止模型运行，恢复工作区会清理原草稿。

如需同源静态权重，构建前将 `JEEWEAVE_SITE_MODEL_DIR` 指向固定版本的模型目录，包含 `config.json`、`generation_config.json`、`tokenizer.json`、`tokenizer_config.json` 、`chat_template.jinja` 和 `onnx/model_q4f16.onnx`。构建验证权重大小与 SHA-256，再把文件复制到静态产物，页面默认选「本站静态文件」。模型文件属于构建资料，不入源码仓库。[固定模型版本](https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX/tree/558750086ed49d78cb701ed6fa85af33fd16453f)

常规自测 L 段用隔离 Worker 回包覆盖补问、编辑、保存、回滚和失败兜底。显式设置 `JEEWEAVE_MODEL_CHECK=1` 后运行 `node apps/demo/tests/run-selftest.mjs M` 可在当前产物上验证真实浏览器推理。

### 课表和收件作业的对象关联

参赛工作台的课表和收件整理共用工作台 v1 存档。课表通过课程记录的 `objectId` 提供归属，作业引用同一个课程对象。旧课程仍可在收件表单选择，确认时补齐缺失的归属。

排课时同步提交课程、对象和待安排列表。从旧课表补录作业时，同步提交作业与课程归属。保存失败回滚本次所有变更。撤销作业会移除本次作业，补齐的课表归属可由后续作业复用。

当前开发优先修复 Bug、完善已接通的功能。最终参赛前须实现并验收[评委体验流程](../../showcases/2026-11-20_StudyHack参赛文档/评委体验流程.md)。发布版本与线上验收见[交付记录](../../showcases/2026-11-20_StudyHack参赛文档/delivery.md)。

本地工作台支持编辑项目阶段、从联系人返回对象、按周／月／年翻看消费分析，以及为一位联系人维护多条联系方式。新增附件可在确认前统一选择归属，参赛演示仅保存文件索引。

右上角头像和设置首页都进入同一个账号页。账号页显示本机资料、当前套餐和可用铢，套餐与余额读取原有会员模块。手机和邮箱支持本地模拟绑定，只在工作区存档保留脱敏结果，模拟操作无外部请求。绑定与资料编辑使用现有工作区同步提交，保存失败时保留原设置。数据管理可导出工作区。办事模板可增改步骤和选择关联对象，轻复盘可安排跟进、处理事项并整理成随记。物品与期限直接提供借还、保修、到期和归还历史的初始样例。

### 将社区方案应用到工作台

在社区已获取的方案卡片或「办事模板」选择「应用」。选择目标功能和可选关联对象；只保存随记或收件摘要时无需选日期。预览展示将写入的步骤、日期和时段，考前方案还可创建备考条目。遇到日程或课表冲突时，预览建议当天其他空档。没有空档且已选「事项」的步骤保留为待安排。事项的日历执行时段沿用同一条记录。应用表单可查看最近结果，同一方案、对象和日期重复应用会打开已有结果。计划和来源随本机备份保存，应用本身不再扣铢。
