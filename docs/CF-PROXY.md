# Cloudflare Pages 资源站代理

LunaTV-config 的 CORSAPI 使用 `url` 转发入口，同时提供订阅格式转换。本项目提供独立的服务端 GET 中继，建议先在单独的 Pages 测试项目上传 `cloudflare/CORSAPI/`。项目内的 `_worker.js` 作为 Pages Advanced Mode 入口。原有订阅产物继续由现有项目提供。

| 变量 | 配置位置 | 含义 |
| --- | --- | --- |
| CF_API_PROXY_ENABLED | DecoTV | 默认 false |
| CF_API_PROXY | DecoTV | 完整中继地址，例如 `https://preview.example.pages.dev/cms` |
| CF_API_PROXY_TOKEN | 两端密钥 | 两端使用相同的专用随机 Token |
| CF_API_PROXY_TIMEOUT | DecoTV | 毫秒，默认 3500，与调用方原有时间上限共同生效 |
| CF_API_PROXY_FALLBACK | DecoTV | 默认 false，开启后允许符合条件的请求直连 |
| CF_API_PROXY_ALLOWED_URLS | Pages | JSON 数组，填写审核过的公网源 API 路径 |

示例允许一个 CMS 与一个特殊详情路径。每次源域名变更后，同步审核并更新 Pages 白名单。

```json
["https://cms.example/api.php/provide/vod","https://special.example/index.php/vod/detail/id/"]
```

Worker 先校验鉴权和目标，再逐跳验证重定向。鉴权、白名单或重定向限制失败会返回策略错误。传输故障及选定的网关错误在总中继时间内至多追加一次尝试。配置启用直连后，CMS 浏览入口只允许从已配置的源回退。Allowlist 应只纳入信任其 DNS 管理方的源。保持此 Worker 使用普通公网 fetch。

## 验收

1. 保存正式 Compose、运行环境、镜像和一致性存储导出，使用 `scripts/backup.sh` 归档。按当前存储方式恢复成独立副本。
2. 为隔离 Compose 指定版本或 digest，专用运行环境文件指向副本。运行 `DECOTV_IMAGE=... bash scripts/deploy.sh docker-compose.yml .env.test`。
3. 验证中文及包含特殊字符的搜索、分页、分类、普通详情、特殊 HTML 详情、后台验证、点播和切集。通过测试 Pages 日志确认 API 出口，通过浏览器网络面板核对媒体走原链路。
4. 在具备独立直连出口的测试环境验证 CF 请求，并分别验证代理关闭、请求超时、网关不可达、关闭回退和错误 Token。保留每种组合的结果。单纯清除应用容器的 HTTP 代理环境变量不足以排除透明代理。
5. 测试回滚可用 `scripts/rollback.sh` 停止测试服务，或附带上一测试镜像重新启动。正式发布前人工确认切换，使用现场 Compose 和固定镜像 digest。正式镜像回滚恢复上一镜像及运行配置。数据恢复只在已核实回滚需要且另行确认后进行。