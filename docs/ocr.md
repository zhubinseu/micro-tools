# 图片转文字 OCR

入口为 /tools/image-to-text/ 和 /en/tools/image-to-text/。本版处理单张 JPG、PNG 或 WebP，复用图片工具的 25 MB、1600 万像素及单边 16384 像素限制。手机拍照使用系统文件选择器的后置摄像头提示，具体支持取决于设备。HEIC 请先转为 JPG。

## 使用

1. 从相册选择、拍照、拖入图片，或按 Ctrl/Command + V 粘贴截图。旋转作用于原图。框选时在预览上拖动，应用后按选区处理。预览缩放不改变识别分辨率。
2. 开始识别后由独立 Worker 运行。增强会按亮度分布调整对比度及反转深色背景。彩色小字丢失时可关闭。长截图按高度顺序处理，相邻片段有重叠，按检测框位置消除接缝重复。
3. 先核对原始文本，尤其是金额、日期、标点与大小写。智能排版按行距、缩进和标点合并换行，两种格式可独立编辑。复制和 UTF-8 TXT 下载使用当前编辑内容。切换图片、清空或成功重试会替换结果。关闭页面前请保存。
4. 本期面向横排印刷文字。复杂多栏、表格、竖排和手写字仍需人工核对。识别失败可缩小图片、裁剪区域或重试。

## 部署

使用 Node.js 20 和 npm ci 安装锁定版本。npm run dev 与 npm run build 自动运行 scripts/prepare-ocr.mjs。首次构建从 Paddle 官方下载 PP-OCRv6 Tiny 的 det 和 rec 两个 ONNX 模型包并校验 SHA-256。构建机需允许访问 paddle-model-ecology.bj.bcebos.com。可事先将同名且校验一致的模型放入 public/ocr/。生成目录不入库。该工具使用 SDK 依赖中的 ONNX Runtime Web，保留已有抠图运行时。更新依赖后复测两项工具。

开始识别时才加载同源 Worker、WASM 和模型，未压缩资源合计约 31 MiB，其中模型约 6 MiB。Cache Storage 可用时仅写入两个模型包，浏览器清理后会重新下载。页面不向 OCR 服务上传图片或识别结果。没有新增 API 密钥、D1 表或云端识别。取消或完成后销毁 Worker。

## 统计与复测

既有运营看板的工具排行展示 image-to-text 使用和完成人数。沿用站点事件通道发送 tool_started、ocr_ready、tool_completed、ocr_empty、ocr_error、ocr_load_error、ocr_cancelled、ocr_copy、ocr_download。准备和成功事件的 value 为从点击开始到对应阶段的毫秒数。事件不含文件名、图片或正文。识别完成仅表示得到非空文本。

构建后在本地 4190 端口提供 out，安装 Playwright 并执行 node tests/ocr.cjs。可用 CHROMIUM_PATH 指向本机 Chromium。测试会实际加载模型，覆盖粘贴、裁剪、取消、暗色长图、跨块重复行、缓存、双语和 TXT。
