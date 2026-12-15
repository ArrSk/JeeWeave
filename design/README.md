# 几微设计中心

[方案 C · 今天与自定义底栏](prototypes/navigation/inbox.html) · [预览图](prototypes/navigation/scheme-c.png)。固定「今天、＋、更多」，可在「更多 → 自定义底栏」更换左右快捷位。当前仅评审原型，暂停后续正式开发。

[日历、空间、功能库对照](prototypes/navigation/views.html) · [雾蓝](prototypes/navigation/views-blue.png) · [墨迹](prototypes/navigation/views-paper.png) · [小栗](prototypes/navigation/views-mint.png)

[五套新版首页对比](prototypes/navigation/styles.html) · [并排预览图](prototypes/navigation/five-inboxes.png)。雾蓝分组处理、墨迹按日阅读、轨道先看时间、小栗逐条翻阅、刻度筛选时效。

先试[收件与安排融合版](prototypes/navigation/inbox.html)，也可以对照[三种原型](prototypes/navigation/index.html)和[功能盘点与取舍](prototypes/navigation/README.md)。本轮优先验证待处理消息与改期，暂缓选择[旧视觉提案](proposals/visual-styles/index.html)。

评审先用手机尺寸检查今天要做什么、怎样快速记录、如何找到更多功能。增加模块时让常用入口保持稳定，其他功能通过功能库和搜索进入。再检查电脑端多栏布局、键盘操作和网页宽屏表现。

## 设计资料

| 要做的事 | 入口 |
| --- | --- |
| 了解目标用户与产品取舍 | [产品背景](../PRODUCT.md) · [三阶段路径](../docs/product/整体设计/产品定位与三阶段发展路径.md) |
| 查现有桌面样式 | [桌面设计系统](system/desktop.md) |
| 比较不同布局 | [四向画廊](prototypes/design-lab/index.html) · [织机](prototypes/design-lab/loom.html) |
| 体验工作台 | [布局原型](prototypes/design-demo/index.html) · [首版工作台](prototypes/design-demo/workbench/index.html) |
| 回看早期探索 | [独立概念稿](prototypes/ui-design-demo.html) |

## 如何存放

- 待选稿进入 `proposals/`，交互试验进入 `prototypes/`，确认的设计规范进入 `system/`。分享压缩包留在本机。
- 工程契约见 [docs/features](../docs/features/)，正式实现见 [Desktop](../apps/desktop/)。设计评审通过后先在桌面实现，体验获用户确认再移植。
- 从仓库根目录执行 `pnpm check:design` 检查原型。原型会引用仓库中的图标和示例脚本，单独复制 HTML 可能不完整。
