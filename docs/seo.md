# Bayaba 搜索与内容维护

## 发布前

- 重点工具的标题、摘要、步骤和问答维护在 `lib/tool-content.ts`，键名沿用注册表工具 ID。其余工具使用原有工具名称和描述。标题优化不会改变路由、搜索名称或收藏记录。
- 在 `lib/topics.ts` 管理分类、场景和教程。分类按注册表分组，场景及教程按工具 ID 顺序展示。每个页面应包含独立的操作判断、示例或检查方法，只有参数不同的需求优先使用原工具预设。
- 在 `i18n/en.json` 写入英文文案。构建时生成英文路由，不直接编辑生成文件。中英文 URL 各自指定 canonical，通过 hreflang 关联。
- 执行 `npm run type-check`、`npm run lint`、`npm run build`，按 [本地测试说明](office.md) 启动静态服务，在同一端口执行 `node tests/seo.cjs` 和 `node tests/bilingual.cjs`。检查抓取路径、标题唯一性、内部链接、语言标记、移动端及点击事件。

## 正式站验证

若站长平台已有验证，不需要重复配置。采用 HTML 标签方式时，在生产构建环境设置相应变量，只填站长平台返回的公开 meta 标签 content 值，不填完整 HTML 或账号凭据。

| 平台 | 可选构建变量 | 生成的 meta 名称 |
| --- | --- | --- |
| Google Search Console | GOOGLE_SITE_VERIFICATION | google-site-verification |
| Bing Webmaster Tools | BING_SITE_VERIFICATION | msvalidate.01 |
| 百度搜索资源平台 | BAIDU_SITE_VERIFICATION | baidu-site-verification |

发布后检查首页源代码，再在相应平台完成验证。提交正式地址 https://bayaba.top/sitemap.xml ，不要提交预览域名。抽查中文和英文工具、教程各一组的索引状态与搜索引擎选择的规范网址。站内链接可达与搜索引擎已收录应分开记录。

## 首月观察

1. 发布当天记录前 28 天的展示、点击、点击率和主要查询。新页面单独分组，避免把没有历史数据误记成增长。
2. 按自然搜索着陆页、语言和设备比较进入工具的会话数与成功使用的会话数。专题、教程及分类点击工具时发送 `topic_tool_clicked`，GA4 参数 source 是页面 slug，label 是工具 ID，category 是工具分类。可注册为事件范围的自定义维度。百度事件沿用原有分类、事件名和工具标签。没有发送输入、文件名或原始查询。
3. 每周优先检查有展示但少点击、有访问却少操作、频繁失败的页面。对同一会话内同一工具的多次完成去重，避免连续编辑放大转化率。以自然搜索进入且至少完成一次工具操作的会话为核心指标。
4. 对比相邻 28 天，按真实查询补充说明或调整标题。记录发布日期与变更内容，避免把同期需求波动当作改版效果。
