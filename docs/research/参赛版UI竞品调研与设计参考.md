# 参赛版 UI 竞品调研与优秀设计参考

整理于 2026-11-24。范围：**参赛版（StudyHack 学习工作台，`sites/jeeweave/`）**，桌面版暂不涉及。
目的：为「当前界面太烂」找改进方向。本文只做参考与方向记录，不是已确认的设计结论，也不代表已排期开发。

---

## 一、同类项目怎么设计界面

### 1. 课表类（手机为主，国内最卷的赛道）

| 项目 | 界面设计思路 |
| --- | --- |
| [轻屿课表 mikcb](https://github.com/Mutx163/mikcb) | 核心理念「**非侵入式感知**」：不逼你打开 App，在**动态岛/超级岛胶囊、桌面小组件、状态栏**直接显示"下一节课"。视觉用 miui-blur 的**动态背景**（噪点纹理+渐变+主色+边缘高光），并强调**界面结构自适应**（经典布局 / 动态背景顶栏双形态切换）。 |
| [上课 shangkeschedule](https://github.com/qiqqqqq517/shangkeschedule) | 开源无广告，卖点是"干净 + 功能全"：课表 / 日程 / 成绩绩点 / 教务导入 / 情侣课表 / 桌面小组件，Compose 统一视觉。 |
| [HyperSchedule](https://github.com/Jursin/HyperSchedule) | 直接对标 **HyperOS 系统原生风格**，把课表做成"像系统自带一样"。 |
| [仿超级课程表 Timetable](https://github.com/Potato-DiGua/Timetable) | 复刻超级课程表的**彩色网格课表**（节次为行、星期为列、课程色块）。 |
| [WakeUp 课程表](https://apps.apple.com/cn/app/wakeup%E8%AF%BE%E7%A8%8B%E8%A1%A8-%E8%B6%85%E7%BA%A7%E5%A5%BD%E7%94%A8%E6%97%A9%E5%85%AB%E5%BF%85%E5%A4%87/id1553402284) | 走**极简美学**：干净网格、柔和课程配色、教务一键导入。口碑关键词"早八必备、好用、好看"。 |

**结论**：课表类已经卷到两条路——①"系统级无感"（动态岛 / 小组件 / 桌面，App 本体反而不是重点）；②"极简干净"（网格 + 柔和色块 + 减装饰）。"五颜六色贴纸墙"的课表已经过时。

### 2. 日程 / 待办工作台类（更接近参赛版的定位）

- **Notion**：侧边栏导航 + 块式内容 + 命令面板（Ctrl+K）+ 极简留白。核心是"入口集中在左侧栏，内容自由拼"。
- **Things 3**（Apple 设计奖）：**"今天"视图优先**，只有必要层级（收件箱 / 今天 / 即将到来），完成动效精致。这是"今天页"该有的气质。
- **滴答清单 TickTick / Todoist**：今天 + 日历 + 看板多视图。Todoist 的**自然语言输入**（"周五交报告"直接解析成截止日期）与参赛版"先记后理"理念一致。

### 3. 国际优秀设计参考（具体看什么）

| 参考 | 链接 | 值得看什么 |
| --- | --- | --- |
| Sea Schedule | [Dribbble](https://dribbble.com/shots/2060949-Sea-Schedule/) | 主题化配色 + 柔和渐变 |
| Education Planner & Learning Schedule | [Dribbble](https://dribbble.com/shots/27719216-Education-Planner-Learning-Schedule-Mobile-App) | 学习日程卡片式排布 |
| SkwelaMate UI/UX Case Study 2025 | [Dribbble](https://dribbble.com/shots/27461940-SkwelaMate-UI-UX-Case-Study-2025) | 完整学生 App 案例研究 |
| Lumina Task & Schedule App | [Behance](https://www.behance.net/gallery/241112577/Lumina-Task-Management-Schedule-App-UI) | 任务 + 日程的界面组织 |
| Hyper-Minimal Scheduling & Calendar App | [Dribbble](https://dribbble.com/shots/27540194-Hyper-Minimal-Scheduling-Calendar-App) | 极简日历 |
| Azi（UX Design Awards 2024 获奖） | [ux-design-awards.de](https://ux-design-awards.de/winners/2024-2-azi) | 获奖产品的信息层级 |
| Shinkansen Timetable App（G-Mark 2025） | [g-mark.org](https://www.g-mark.org/zh-CN/gallery/winners/33099?companies=5c5c685a-6eb5-4891-8648-f7b0067672ec&years=2025) | 时刻表 App 怎么处理"信息密度" |

---

## 二、提炼出的界面规律（可复用）

1. **首屏只回答一个问题**：好的工作台把"今天要做什么"放首屏，其余入口收起。当前参赛版是"三根柱子 + 右列卡片"，首屏被切碎。
2. **课表 = 网格 + 色块，但色块要克制**：节次为行、星期为列不变，差异全在配色柔和度、圆角、留白、深浅主题上。
3. **动效是"状态感知"，不是炫技**：课前/课中/临近上课的差异化反馈、完成勾选的微动效，让人觉得"它懂我现在的状态"。
4. **命令面板是一等公民入口**：Notion 的 Ctrl+K、参赛版已有的 `/` 搜索命令是正确方向，但要把它做成真的主入口，而不是藏在顶栏的搜索框。
5. **深浅主题 + 自适应是底线**：2024–2025 竞品基本都做浅色/深色 + 手机/桌面自适应。

---

## 三、对照当前参赛版的观察（可逐条验证）

当前参赛版首页（`sites/jeeweave/concept/index.html` 的「今天」视图）：

- 左侧功能栏有 **14 项**（收件箱 / 今天 / 事项 / 课表 / 日历 / 对象 / 随记 / 费用 / 联系人 / 附件 / 助手 / 功能全貌 / 功能管理 / 设置），入口太多、层级不分明。
- 布局是「功能栏 + 工作区侧栏 + 中间时间线 + 右列 4 张卡片」四列，桌面宽屏下信息密度偏高，第一次打开不知道该看哪。
- 配色是浅蓝灰背景 + 蓝色主色 + 橙黄（逾期/时间标记），整体偏"企业工具"，缺消费级产品的材质感与主题协同。
- 时间线已有"现在"标记、已完成折叠、逾期事项，这些结构是好的；问题主要在**整体信息架构和视觉气质**，不在单点功能。

> 说明：以上观察来自 2026-11-19 首页截图与源码结构，未逐像素核对；具体改动前应先按[首版工作台 Demo 设计说明「怎样找到自己满意的 UI」](../history/records/2026-10-24-首版工作台Demo设计说明.md#怎样找到自己满意的-ui)的方法，用同一批示例作业做前后对比。

---

## 四、下一步建议（未排期，待用户确认）

1. **做首屏对比**：用同一批示例作业，做两个首页方向（A 保持现状 / B 把"今天要做什么"提到首屏、收起次要入口），比"录入→找回→补日期"哪条更顺。
2. **收一个视觉参考板**：把上面 Dribbble / Behance 的好设计截图收集成对照板，圈出"愿意保留 / 第一次找不到 / 看久了累"三处。
3. **只改一项**：先试"信息密度"（减边框、加留白、合并侧栏），或先试"配色/主题协同"（浅蓝灰 + 蓝 + 橙黄 → 更克制的色彩系统），每轮只改一项再对比。

---

## 五、参考链接汇总

- [轻屿课表 mikcb](https://github.com/Mutx163/mikcb) · [上课 shangkeschedule](https://github.com/qiqqqqq517/shangkeschedule) · [HyperSchedule](https://github.com/Jursin/HyperSchedule) · [仿超级课程表 Timetable](https://github.com/Potato-DiGua/Timetable) · [WakeUp 课程表](https://apps.apple.com/cn/app/wakeup%E8%AF%BE%E7%A8%8B%E8%A1%A8-%E8%B6%85%E7%BA%A7%E5%A5%BD%E7%94%A8%E6%97%A9%E5%85%AB%E5%BF%85%E5%A4%87/id1553402284)
- [Sea Schedule](https://dribbble.com/shots/2060949-Sea-Schedule/) · [Education Planner](https://dribbble.com/shots/27719216-Education-Planner-Learning-Schedule-Mobile-App) · [SkwelaMate](https://dribbble.com/shots/27461940-SkwelaMate-UI-UX-Case-Study-2025) · [Lumina](https://www.behance.net/gallery/241112577/Lumina-Task-Management-Schedule-App-UI) · [Hyper-Minimal Calendar](https://dribbble.com/shots/27540194-Hyper-Minimal-Scheduling-Calendar-App) · [Azi](https://ux-design-awards.de/winners/2024-2-azi) · [Shinkansen Timetable](https://www.g-mark.org/zh-CN/gallery/winners/33099?companies=5c5c685a-6eb5-4891-8648-f7b0067672ec&years=2025)
