# Harness 终端体验

在 Windows 双击本目录的[启动 Harness 终端](启动Harness终端.cmd)，或从仓库根目录运行 `node apps/cli/homework-demo.mjs`。输入 `/base.help` 查看命令。交互启动默认使用空白本地工作区，首次确认保存后将资料写入 `apps/cli/data.local/workspace.json`，下次启动自动读取。

运行 `node apps/cli/homework-demo.mjs --demo` 进入内存示例，下面的示例编号和日期适用于该模式。管道调用可传 `--demo` 加载这组完整示例，或传 `--workspace 文件` 使用持久工作区。省略参数时，管道调用保留基本示例。

## 示例工作区

输入以下命令可以直接阅览已准备好的虚构资料。

```text
/courses.show --week 10
/courses.show --date 2026-11-12
/inbox.show
/homework.show
/expense.show --period month
```

第 10 周包含正常上课、材料实验调出及调入、离散数学停课。已有一份待完成的实验报告和一份已完成的错题整理。消费示例含支出、收入和月度预算。

想试修改，可用 `/homework.complete --id homework-sample-notice-lab` 完成报告，或用 `/expense.update --id sample-print --amount 6` 修改打印费，再用 `/base.confirm` 保存到示例会话。

## 日常写入

所有写入先显示预览，输入 `/base.confirm` 保存。用 `/base.cancel` 放弃预览，或用 `/base.undo` 撤销当前会话最近一次保存。出现命令错误时，未确认的预览自动取消。查询成功后可继续确认之前的预览。

| 操作 | 例子 |
| --- | --- |
| 设置学期 | `/courses.term --start 2026-09-07 --weeks 16` |
| 编辑整门课程 | `/courses.edit --id 课程编号 --teacher 王老师 --room 教一201 --weeks 1-8,10` |
| 收录通知原文 | `/inbox.add --source chat --text "周五交第一章习题"` |
| 完成或恢复作业 | `/homework.complete --id 作业编号`、`/homework.reopen --id 作业编号` |
| 新增账目 | `/expense.add --title 公交 --amount 2.50 --category 交通` |
| 修改或删除账目 | `/expense.update --id 账目编号 --amount 3.00`、`/expense.remove --id 账目编号` |
| 设置月度预算 | `/expense.budget --amount 500` |

课程编号用 `/courses.list` 查看，作业编号用 `/homework.show` 查看，账目编号用 `/expense.list` 查看。账目金额填写正数，类别为「收入」时记为收入，其余类别记为支出。预算填 `0` 可关闭预算约束显示。

`/courses.edit` 修改课程本身，`/courses.move` 处理某一次课，`/courses.term` 设置整个学期。`/expense.list` 用于查账目编号，`/expense.show` 汇总本地账目，`/expense.summary --input JSON` 计算临时传入的账目。

### 工作区与保存

工作区按插件保存课程、通知、作业和账目，每次确认在同一文件内一次提交。若另一个终端已保存，旧会话拒绝覆盖，重新打开即可读取最新记录。保存进行中会使用相邻的 `.lock` 文件，异常中断后若文件残留，可在关闭所有使用该工作区的终端后清理锁文件。

CLI 本地工作区与其他端的数据各自保存。可用 `/base.backup` 读取该 CLI 的快照，使用 `/base.restore` 预览恢复。

## 彩色阅览

| 命令 | 内容 |
| --- | --- |
| `/courses.show --week 10` | 第 10 周的周一至周日课表，按日显示课程、节次、时间、地点和状态。 |
| `/courses.show --date 2026-11-10` | 指定日期的课表。正常、调入、调出和停课各有文字和颜色。 |
| `/inbox.show` | 已收录的原通知及编号。 |
| `/homework.show` | 作业状态、截止、执行时段和原通知编号。 |
| `/expense.show --period month` | 当前账目的支出、预算和分类。周期可选 `week`、`month` 或 `year`，也可用 `--date YYYY-MM-DD` 查看指定日期所属的周期。 |

终端交互时启用颜色，设置 `NO_COLOR` 可关闭。管道调用输出 JSON。番茄钟、轻复盘、备考、助手、权益和同步在 CLI 中暂停。

日常用 `/inbox.show`、`/homework.show` 和 `/courses.show` 阅览，管道调用同样可读取 JSON。旧入口 `/inbox.list`、`/homework.list`、`/courses.on` 和 `/homework.reschedule-from-notice` 继续兼容脚本，已从默认帮助隐藏。

## 群通知转作业

```text
/inbox.show
/courses.list
/homework.from-notice --notice homework-demo-original --course english --title "大学英语写作提纲" --due 2026-11-13
/homework.show
/base.confirm
/homework.show
```

确认前列表里还没有「大学英语写作提纲」，确认后可查到它及关联的课程和原通知编号。再对同一通知执行收录命令会提示重复。可用 `/base.undo` 撤销，再用 `/homework.show` 核对结果。

终端接入 [作业插件](../../harness/plugins/homework/README.md)，用虚构原文和课程提供两个只读查询。

同一终端还可执行 `/homework.schedule`、`/homework.reschedule` 和 `/homework.calendar`，用于安排执行时段、更新截止和按日查询。改截止时可选带上改期通知。

```text
/homework.reschedule --id homework-homework-demo-original --due 2026-11-15 --notice homework-demo-reschedule
/base.confirm
```

原站命令与平台能力的接入状态见 [PAYATHON 功能提炼](../../harness/plugins/payathon/README.md)。

## 课表导入与调课

```text
/courses.import-csv --csv "材料力学,王老师,实验室,1,3,4"
/base.confirm
/courses.move --id english --original 2026-11-10 --date 2026-11-12 --start 1 --end 2 --room 教二201
/base.confirm
/courses.show --week 10
/courses.show --date 2026-11-12
```

两次查询分别显示原课次调出和新课次调入。用 `/courses.restore --id english --original 2026-11-10` 预览恢复原安排，再确认。CSV 每行一门课，多行文本可在双引号参数中用 `\n` 分隔。[课表插件契约](../../harness/plugins/courses/README.md)
