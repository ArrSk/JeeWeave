# 几微 · 赛事档案

按用途找资料：[TRAE](2026-12_TRAE/README.md) · [StudyHack](studyhack/) · [PAYATHON](payathon/) · [OPC](opc/) · [通用准备与论坛帖](general/)。运行中的展示页面见[演示站](../apps/demo/README.md)。

| 赛事 | 交付类型 | 状态 | 入口 |
| --- | --- | --- | --- |
| 2026 年 12 月 TRAE AI 全国大学生创造力大赛 | TRAE 响应式站点 | 筹备中 | [独立工程与文档](2026-12_TRAE/README.md) |
| 2026 年 11 月 Qoder 高校创造力大赛 · StudyHack 学习科研赛道 | Qoder Sites 前端 Demo | 版本留档，提交回执待核验 | [赛事档案](studyhack/submission/README.md)、[交付记录](studyhack/submission/delivery.md)、[最终参赛帖](studyhack/submission/几微JeeWeave-天池参赛帖-最终版.md) |
| 2026 年 12 月 PAYATHON · Vibe Pay | 网页应用与支付体验 | 已准备提交材料，提交状态待核验 | [赛事档案](payathon/README.md)、[交付记录](payathon/delivery.md) |
| OPC 报名 | 报名材料 | 留档 | [商业计划书](opc/application/几微JeeWeave-微型商业计划书-2026-11-12.md) |
| 早期参赛准备与作品帖 | 历史材料 | 留档 | [参赛定位](general/preparation/JeeWeave参赛定位与准备_2026-11-08.md)、[Qoder 作品帖](studyhack/qoder-post/几微JeeWeave-天池作品帖.md) |

## 目录约定

每场比赛设一个主入口，目录使用 `YYYY-MM_赛事名/`，已有精确日期的目录沿用原名。目录内：

- `README.md`：交付要求、实际范围、验收条件与材料索引。
- `delivery.md`：构建方式、部署或成品入口、源码提交或标签和验证证据。
- `assets/`：该场使用的图片与素材。
- 正文文档只保留**最终版**。被取代的版本、默认命名截图和阶段性分析移入 [archive/competition](../docs/archive/competition/)，不要靠文件名区分新旧。

## 与其他目录的关系

- TRAE 单独维护参赛需求、任务、源码和交付记录，统一位于 [2026-12_TRAE/](2026-12_TRAE/README.md)。
- StudyHack 与 PAYATHON 的站点实现均来自 `apps/demo/`。各自的交付记录标明对应的部署、构建和核验范围。赛事材料集中到各自档案，站点源码保持一份。
- 特定展示归 `showcases/`，共用演示站源码位于 `apps/demo/`，详见[仓库设计与终端开发](../docs/development/现行流程/仓库设计与终端开发.md)。
- 要交付真实应用且能力属于几微时，在对应客户端的源码目录开发。赛事档案链接当时使用的产品版本和验收记录。正式 Web 和 Android 目前暂停，恢复开发按单独任务安排。
- 要独立运行的赛事应用可在 `apps/<应用名>/` 建立。需要独立维护和发布时，再决定是否拆仓。
- 带日期的实现过程与问题分析属于历史，放 [history/records](../docs/history/records/)；本目录只保留结论和交付入口。
