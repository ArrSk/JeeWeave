# 多端共用业务

| 目录 | 内容 | 使用方 |
| --- | --- | --- |
| [courses](courses/) | 课程导入、周次解析、课次展开和调整 | 桌面、手机渲染器、Harness 课程插件 |
| [assistant](assistant/) | 意图校验和草稿执行协议 | 桌面、手机 |
| [reminders](reminders/) | 提醒校验、日期筛选和修订标识 | 桌面、手机、助手 |

这里放多个使用方已经需要的业务规则。通用日期计算放 [core](../core/)，客户端界面、数据库写入和系统通知由调用方负责。接口边界见[接口文档](../../../docs/development/内置插件接口.md)。

桌面和手机使用同一个打包文件清单。新依赖需加入根 `package.json` 的 `build.files`，执行 `pnpm check:repo` 并复验相应客户端。课程插件可单独运行 `node --test harness/plugins/courses/*.test.mjs`。
