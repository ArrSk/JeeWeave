# 几微 · 参赛前端 Demo

本目录用于阿里天池高校创造力黑客松的 StudyHack 交付。它是独立的前端演示，与正式 `web/` Web/PWA、`mobile/` Android 和 `desktop/` 桌面应用分开开发和交付。[赛事档案](../docs/competition/2026-11-20_StudyHack参赛文档/README.md)

| 路径 | 用途 |
| --- | --- |
| `jeeweave/workbench/` | 当前参赛工作台，构建到 `/`。`index.html` 管页面结构，`css/` 管样式，`js/app.js` 接线，`js/core.js`、`js/command-core.js`、`js/exam-plan.js` 承担各自的独立逻辑，`js/seed.js` 提供示例数据。 |
| `jeeweave/concept/` | 旧版概念页，构建到 `/classic/`，供对照和回退。 |
| `jeeweave/demo/` | 设计说明页面，发布在 `/about/`。 |
| `jeeweave/teacher/` | 教师体验页，构建到 `/teacher/`。包含虚构调课、命令与表单双向编辑、组件开关和经验清单的操作示例。 |
| `jeeweave/tests/` | 当前工作台、旧概念页和历史原型的测试。按下文选择入口。 |
| `jeeweave/archive/` | [未纳入发布的原型和试验](jeeweave/archive/README.md)。 |
| `jeeweave/dist/` | 本地静态构建产物。构建会重建此目录，由 Git 忽略。 |

## 教师体验展示

[教师体验页](https://jeeweave-teaching-review.tangyjellyfish8.chatgpt.site)供老师直接体验。仓库内的[单文件 HTML](jeeweave/teacher/几微-教师体验.html)也可直接发送，双击离线打开。体验覆盖虚构调课、组件开关、命令与表单双向编辑以及 Skill 计划应用。助手输出采用预设示意，Skill 和插件安装均为可操作原型。页面另提供电脑与手机浏览器可打开的[完整公开 Demo](https://jeeweave-jvcwncypndb.qoder.zone/?experience=1)，简述营收设想和多端互通方向。

## 本地开发与检查

在仓库根运行 `pnpm site:build` 后运行 `pnpm site:preview`，打开终端显示的本机地址。当前与旧版参赛截图随构建合并到 `/shots/`，本机 Qoder Sites 发布绑定由 Git 忽略。

对象详情使用工作区同步事务删除对象、阶段进度和各记录中的对象引用。事项、课程、资料等记录保留。写入失败整体回滚，成功后刷新对象索引和视图，并提供撤销。保存及备份的 `objectsComplete` 表示对象表已完整，读取时按原表恢复。缺少该标记的旧版存档继续合并默认对象。

顶栏全局搜索统一查找事项、收件、随记、对象、附件、联系人、物品、费用、课程、考试和办事模板。附件仍可在列表按格式筛选。

| 要检查的范围 | 入口 |
| --- | --- |
| 当前工作台的样式静态检查（约 0.2 秒，零依赖） | `pnpm site:check:css`。查跨表同条件覆盖、同文件重复声明、字号 < 11px、内联布局样式、媒体查询外置、未定义变量。基线文件 `tests/workbench-css-baseline.json` 只允许缩小。 |
| 当前工作台的命令和备考逻辑 | `pnpm site:test` |
| 当前工作台命令或备考专项交互 | `node sites/jeeweave/tests/command-host-ui.cjs` 或 `node sites/jeeweave/tests/exam-plan-ui.cjs` |
| 当前工作台快速录入、抽屉和窄屏筛选 | `node sites/jeeweave/tests/mobile-polish-ui.cjs` |
| 参赛构建的完整工作台交互 | `pnpm site:test:ui`。自动构建、预览、运行 Electron 自测，在子进程退出后清理本轮测试资料。 |
| 只跑完整自测的某几段 | `pnpm site:test:ui:only A,D`。分段名为 `A B C D H4 E F G H H2 H3 J K L I`；跨段依赖用 `--with=C` 显式补。 |
| 旧版概念页 | `workbench-commands.test.cjs`、`workbench-command-ui.cjs`、`local-workspace-ui.cjs` 等。以脚本实际载入的页面为准。 |
| 历史原型 | `demo-review.test.mjs`、`review-ui.cjs`、`systems-ui.cjs`。 |

### 浏览器内助手

工作台「助手 → 用本机模型整理文字」按需启动 Web Worker。Transformers.js 运行库随静态站点构建，Qwen3-0.6B-ONNX q4f16 的固定版本默认按所选来源下载。首次下载权重约 570 MB，需要 WebGPU 半精度支持。需要启动模型时，用户须先同意所选下载源。明确的单条截止可直接生成草稿。输入、模型生成和草稿处理均在浏览器内完成。

模型接收原文或单条草稿的名称改写指令，返回待核对的文本。原文有明确分隔时，页面先按分隔逐段提供给模型；可确定的日期和起止时间从原文读取。确认保存时才把原文和事项一起提交到工作台 v1 存档。提交失败保留草稿，撤销走现有撤销栈。关闭助手会停止模型运行，恢复工作区会清理原草稿。

如需同源静态权重，构建前将 `JEEWEAVE_SITE_MODEL_DIR` 指向固定版本的模型目录，包含 `config.json`、`generation_config.json`、`tokenizer.json`、`tokenizer_config.json` 、`chat_template.jinja` 和 `onnx/model_q4f16.onnx`。构建验证权重大小与 SHA-256，再把文件复制到静态产物，页面默认选「本站静态文件」。模型文件属于构建资料，不入源码仓库。[固定模型版本](https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX/tree/558750086ed49d78cb701ed6fa85af33fd16453f)

常规自测 L 段用隔离 Worker 回包覆盖补问、编辑、保存、回滚和失败兜底。显式设置 `JEEWEAVE_MODEL_CHECK=1` 后运行 `node sites/jeeweave/tests/run-selftest.mjs M` 可在当前产物上验证真实浏览器推理。

### 课表和收件作业的对象关联

参赛工作台的课表和收件整理共用工作台 v1 存档。课表通过课程记录的 `objectId` 提供归属，作业引用同一个课程对象。旧课程仍可在收件表单选择，确认时补齐缺失的归属。

排课时同步提交课程、对象和待安排列表。从旧课表补录作业时，同步提交作业与课程归属。保存失败回滚本次所有变更。撤销作业会移除本次作业，补齐的课表归属可由后续作业复用。

当前开发优先修复 Bug、完善已接通的功能。最终参赛前须实现并验收[评委体验流程](../docs/competition/2026-11-20_StudyHack参赛文档/评委体验流程.md)。发布版本与线上验收见[交付记录](../docs/competition/2026-11-20_StudyHack参赛文档/delivery.md)。

本地工作台支持编辑项目阶段、从联系人返回对象、按周／月／年翻看消费分析，以及为一位联系人维护多条联系方式。新增附件可在确认前统一选择归属，参赛演示仅保存文件索引。

右上角账户入口可模拟登录、编辑本地显示资料并导出工作区。办事模板可增改步骤和选择关联对象，轻复盘可安排跟进、处理事项并整理成随记。物品与期限直接提供借还、保修、到期和归还历史的初始样例。
