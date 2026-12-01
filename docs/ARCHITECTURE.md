# DecoTV 资源站代理架构

基准为 v1.5.0，提交 c02a9db1e9d19606c98a884d23610eef8a7c029b。

```mermaid
flowchart TD
  S["搜索、普通与特殊详情"] --> D["downstream.ts"]
  B["分类、浏览分页"] --> C["CMS 代理路由"]
  V["后台资源站验证"] --> F["fetchSourceApi"]
  D --> F
  C --> F
  F --> W["Cloudflare Pages /cms"]
  F --> O["原资源站"]
  W --> O
```

| 范围 | 源码入口 |
| --- | --- |
| 聚合搜索、单源搜索、建议、WebSocket | `src/app/api/search/**` 调用 `searchFromApi`，首次与后续页进入 `searchWithCache` |
| 普通与特殊详情 | `src/app/api/detail/route.ts` 调用 `getDetailFromApi`。普通详情尝试 `ac=detail` 和 `ac=videolist`，特殊详情读取 HTML |
| 分类与浏览页 | `useSourceFilter.ts`、`useBrowseVideos.ts`、`douban/page.tsx` 经过 `/api/proxy/cms` |
| 后台源验证 | `src/app/api/admin/source/validate/route.ts` 单独发起关键词验证 |
| TVBox | `tvbox/search` 与 `tvbox/douban` 的内部搜索和详情复用上述服务。原生 TVBox 导出和 CSP 插件可以由独立客户端直接访问源 |
| 播放 | `play/page.tsx` 交由 HLS.js；启用过滤时，`episode-rewriter.ts` 和 `m3u8-filter/route.ts` 处理主/子列表及媒体地址，媒体路由留待后续独立改造 |

第二阶段媒体设计应按最终播放列表 URL 解析 URI，覆盖变体列表、音轨、字幕、分片、初始化段和 KEY。按来源域名与资源类型记录成功率、延迟和失效时间。失败阈值触发短时间熔断，冷却后允许有限探测。优先直连，按需启用独立媒体线路。

测试环境先确认当前存储类型。Redis、Kvrocks 或 Upstash 使用一致性快照与隔离数据库；localstorage 使用独立浏览器资料并导入配置。应用容器使用独立 Compose 项目和下载卷，端口 3300 仅绑定 LXC 回环。使用 SSH 转发访问测试站点。备份包含运行环境、Compose、数据快照和原镜像，存储在 LXC 私有目录。