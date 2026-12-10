# 几微服务端

`preview.mjs` 提供本地工作台预览和隔离测试入口。`live.mjs` 使用正式站配置，将工作区、账号和权益接口接入同一 HTTP 入口。

先在仓库根目录执行 `pnpm site:build`。本地预览运行 `pnpm site:preview`；正式环境的启动、持久卷和升级回退见[站点部署说明](../demo/README.md)。业务与 Harness 的边界见[服务端架构](../../docs/development/现行流程/服务端架构与迁移.md)。
