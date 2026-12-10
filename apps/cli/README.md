# 群通知转作业

在 Windows 双击本目录的[启动 Harness 终端](启动Harness终端.cmd)，或从仓库根目录运行 `node apps/cli/homework-demo.mjs`。输入 `/base.help` 查看逐行列出的命令，或按下列步骤体验。终端使用内存工作区，退出后自动清空。

```text
/inbox.list
/courses.list
/homework.from-notice --notice homework-demo-original --course english --title "大学英语写作提纲" --due 2026-11-13
/homework.list
/base.confirm
/homework.list
```

确认前查询得到空列表，确认后得到同一条带课程和原通知编号的作业。再对同一通知执行收录命令会提示重复。可用 `/base.undo` 撤销，再用 `/homework.list` 核对结果。

终端接入 [作业插件](../../harness/plugins/homework/README.md)，用虚构原文和课程提供两个只读查询。

同一终端还可执行 `/homework.schedule`、`/homework.reschedule-from-notice` 和 `/homework.calendar`，用于安排执行时段、按改期通知更新截止和按日查询。专注计时从 `/focus.start` 进入，确认后可通过 `/focus.status` 查询。输入 `/base.help` 查看备考、费用、复盘、助手方案、签到计算和工作区合并的参数。原站命令与平台能力的接入状态见 [PAYATHON 功能提炼](../../harness/plugins/payathon/README.md)。

## 课表导入与调课

```text
/courses.import-csv --csv "材料力学,王老师,实验室,1,3,4"
/base.confirm
/courses.move --id english --original 2026-11-10 --date 2026-11-12 --start 1 --end 2 --room 教二201
/base.confirm
/courses.on --date 2026-11-10
/courses.on --date 2026-11-12
```

两次查询分别显示原课次调出和新课次调入。用 `/courses.restore --id english --original 2026-11-10` 预览恢复原安排，再确认。CSV 每行一门课，多行文本可在双引号参数中用 `\n` 分隔。[课表插件契约](../../harness/plugins/courses/README.md)
