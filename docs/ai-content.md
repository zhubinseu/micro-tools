# AI 内容处理 P0

五个工具在浏览器内处理已有素材。中文入口位于 `/tools/{slug}/`，英文入口位于 `/en/tools/{slug}/`。不需要模型服务或 API 密钥。

| slug | 使用方式 | 输出 |
| --- | --- | --- |
| markdown-to-word | 粘贴 Markdown 或打开 UTF-8 文稿，在分屏中检查内容 | 原生 DOCX 标题、段落、表格、列表文本、代码及内嵌图片 |
| markdown-to-image | 同一文稿切换到 PNG | 四档宽度、三种样式，默认 1200 px，超长时按顺序打包 PNG |
| markdown-to-pdf | 同一文稿切换到 PDF | A4 图片分页，无法选择文字 |
| mermaid-preview | 输入 Mermaid 源码或单个 fenced Mermaid 代码块 | 本地预览、缩放、错误行定位（解析器返回行号时）和 PNG 下载 |
| icon-organizer | 导入多个图标或图标提取器的 ZIP，调整顺序、边长、留白和前缀 | 透明背景 PNG 和顺序编号的 ZIP |

## 边界与维护

- 转换页和原 Markdown 编辑器共用草稿。保留原始 Markdown 导出功能。插入本地图片会在文末追加 data URI，可能超过浏览器本地存储配额，重要内容应导出为源文件备份。导出忽略原始 HTML，外链与相对路径图片会提示先替换。文稿最多 400 万字符（含图片编码），正文最多 10 万字符，内嵌图片合计最多 1600 万像素。长图和 PDF 按宽 800 CSS 像素排版，PDF 限高 10000 CSS 像素，长图限高 80000 CSS 像素，单张超过 15000 像素高或 1600 万像素时分段。PDF 分页会尽量避开行和表格行，超大块可能跨页。
- Mermaid 通过构建脚本复制到静态资源，在限制脚本和网络的独立沙箱内渲染，结果仅以图片预览。禁用自定义配置指令。最多 2 万字符。切换示例会替换源码。
- 图标支持 PNG、JPEG 和 WebP，及站内提取器生成的无压缩 PNG ZIP。限 100 个、合计 25 MB、2400 万像素。处理保留图片原有背景，去背景可先使用图标提取器。
- 运行 npm run build 后按 docs/office.md 启动静态服务和 Playwright。执行 node tests/ai-content.cjs 检验文件结构、分页、尺寸、导入异常、图表渲染和移动布局。执行 node tests/bilingual.cjs 检验两种语言的路由与元数据。
