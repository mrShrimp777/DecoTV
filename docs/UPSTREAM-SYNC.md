# 跟踪官方版本

原始开发基准为 `c02a9db1e9d19606c98a884d23610eef8a7c029b`。Fork 作为 `origin`，官方仓库作为 `upstream`。自定义工作保存在 `custom`，代理功能通过 `feature/cf-api-proxy` 提交。

每次升级先执行 `git fetch upstream --tags`，从拟升级的官方 tag 开临时分支，确认官方版本可完成原始 amd64 构建，再合并或逐提交应用自定义改造。重查 `downstream.ts`、CMS 路由和后台验证调用点，新入口都应经过共享请求模块。同步检查 Dockerfile、Node 和 pnpm 版本以及存储兼容性。

完成本地及 CI 测试、隔离部署、回退验证后，从已验收提交创建形如 `v1.5.0-cf.1` 的 tag。GHCR 会生成该版本标签及 `sha-<完整提交>` 标签。生产 Compose 用记录的镜像 digest 固定版本。Fork 应仅启用所需工作流，官方 `docker-image.yml` 与自定义生产发布的触发范围独立。