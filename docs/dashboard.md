# Bayaba 运营看板

看板位于 `/admin/analytics/`，独立于工具站布局，不加载广告或访问统计脚本，不列入 sitemap。已部署版本可用 `/admin/analytics/?demo=1` 预览交互，演示数据完全在页面本地生成。演示模式不读取数据库；真实模式读取失败不会自动回退到模拟数字。

## 正式环境接入

1. 在 micro-tools 所在 Cloudflare 账户创建独立 D1 数据库，建议名为 `bayaba-audience`。在 D1 控制台运行 [建表脚本](../migrations/0001_audience.sql)，包含联合主键、查询索引和清理触发器。使用已授权的 Wrangler 也可按下方命令执行。
2. 项目已使用 wrangler.toml。将下面的生产环境绑定写入该文件，替换为真实数据库名称和 UUID。只给生产分支绑定生产库。请勿在预览分支绑定真实统计库。
3. 在 Workers & Pages → micro-tools → Settings → Variables and Secrets 中，将生产环境的 `DASHBOARD_KEY` 保存为加密的 Secret。建议用密码管理器生成 48 位以上随机英数字符串，最低 32 个字符。不要使用 Cloudflare 登录密码或 API Token，不要把密钥提交到 Git 或放入 URL。
4. 部署后打开 https://bayaba.top/admin/analytics/ ，输入密钥。只有页面外壳公开，所有读请求由服务端校验，响应仅含汇总数据且禁止缓存。可在 Cloudflare Access 对 `bayaba.top/admin/*` 额外限制本人邮箱。独立接口仍需密钥。不要给公开采集 POST 增加登录跳转。
5. 使用未被排除的浏览器进入正式工具，输入内容完成一次操作，刷新看板核对人数和工具排名。建议在 Cloudflare 对 `/api/audience` 做请求频率限制，按实际流量调节。公开浏览器信号可能被伪造，不适合作为结算依据。

```toml
[[env.production.d1_databases]]
binding = "AUDIENCE_DB"
database_name = "bayaba-audience"
database_id = "<D1 数据库 UUID>"
```

已绑定数据库后可在仓库根目录执行以下命令初始化表。

```sh
npx wrangler d1 execute bayaba-audience --env production --remote --file=migrations/0001_audience.sql
```

[Cloudflare Pages 绑定说明](https://developers.cloudflare.com/pages/functions/bindings/) · [Wrangler 环境配置](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)

## 访问口径

- 北京时间自然日。今天、近 7 天、近 30 天均包含今天。上方卡片按所选时段去重，下方曲线每天单独去重。日报 CSV 不应相加作为整月独立人数。
- [真人与有效访客](visits.md) 复用可信操作和前台时间规则。近 5 分钟活跃取有统计活动的浏览器，每分钟刷新一次，不代表精确并发。工具成功率为该工具至少成功一次的访客占该工具使用访客的比例。
- 来源按周期内最早记录的类别归因。只记录直接或未知、Google、Bing、百度、其他外链和站内跳转。浏览器不提供来源时无法还原，搜索域名也可能含付费访问。
- 留存按近 90 天内首访日计算，次日和第 7 日按指定自然日回访。只统计首访在所选周期且已到观察日的浏览器。今天仍未结束，数据会变化。看第 7 日留存请选择近 30 天。
- 独立于 GA4 和百度统计，不读取旧报表，不回填接入前的历史。早于接入日的图表空档以 0 表示。服务已连接但无记录时另有提示。未绑定 D1、未配置长密钥、表结构异常返回 503，错误密钥返回 401，预览域名返回 403。
- 浏览器保存随机 UUID，90 天轮换。统计表只记录 UTC+8 日期、浏览器随机标识、工具 ID、来源分类、有效及成功标志、首次和最近活动时间。每个浏览器每工具每日最多一行，首次插入新记录时删除窗口外的记录。不写入 IP、完整来源 URL、文件名或正文。该标识不发送给 GA4 或百度。关闭访问统计会清除本地标识并停止后续采集，不会删除已有数据库记录。
- 共享设备、拦截脚本、清除存储和跨浏览器可能影响估算。上线前按实际服务对象核对隐私说明与同意设置。

## 本地验收

完成 `npm run build` 后执行 `node tests/dashboard.cjs`。依赖仓库 Wrangler 附带的 Miniflare 与 esbuild，以及原测试使用的 Playwright 和 Chromium。支持由 CHROMIUM_PATH 指定本地浏览器。该测试使用临时 D1 和随机测试密钥，验证读写、无权访问、重复上报、真实工具输入、按日留存、CSV 与移动端。另运行 `npx wrangler pages functions build` 检查 Pages Functions 编译。
