# 中英文站点

中文使用原路径。英文在相同路径前加 `/en`。例如 `/tools/pdf-merge/` 和 `/en/tools/pdf-merge/` 分别提供两种语言。选择语言会切换到当前工具的对应页面，保留查询参数和锚点。进入根首页时会读取上次手动选择的语言。直接访问工具链接时使用链接指定的语言。浏览器禁用本地存储时仍可手动切换。

切换语言会加载新页面。正在处理的文件、未保存输入和测评进度不会跨页面传递。收藏、最近使用和 Markdown 草稿共用原存储键。Markdown 示例只在未修改时跟随界面语言。

## 维护

- 在 `app/(zh)`、`components`、`lib`、`hooks` 或 `workers` 维护源码。运行 `node scripts/localize.mjs` 生成英文静态路由和模块。开发、构建、类型检查和 lint 的 npm 脚本会先执行生成。开发服务器运行中修改文案后需要再次生成。
- `i18n/en.json` 用原文索引英文译文。构建器通过 TypeScript 语法树处理源码字面量、JSX 文本及模板片段，漏译会报告文件与原文并停止构建。首尾空白不计入索引。用户数据不参与构建。需要不同语序的动态文本可参考 `lib/locale.ts` 的页码格式化。
- 保持工具 ID、持久化键和协议值为稳定的英文常量。中英文名称自动加入搜索索引，注册表 keywords 可追加别名。新路由应同步检查语言路径映射、站点地图和跨语言跳转。
- 共享模块（例如 store）、外部资源与图片内文字不由生成器处理。需要单独检查。生成目录 `app/en` 和 `generated/en` 不入库。

## 验证

执行 `npm run type-check`、`npm run lint` 和 `npm run build`。使用 `python3 -m http.server 4190 --bind 127.0.0.1 --directory out` 提供静态文件。参照 office.md 配置 Playwright 和 Chromium 后运行 `node tests/bilingual.cjs`，再运行已有的 phase-one、image-studio 和 office 测试。
