import searchNames from '@/generated/en/search.json';
const aliases: Record<string, string[]> = searchNames;
/**
 * 配置驱动的工具注册表
 *
 * 这是整个 Micro-Tools 的元数据中心。每个工具只需在此处登记一条
 * ToolMeta 记录，即可被以下系统自动消费：
 *   - 首页工具卡片        (app/page.tsx)
 *   - 工具列表页          (app/tools/page.tsx)
 *   - 动态路由预渲染      (app/tools/[slug]/page.tsx → generateStaticParams)
 *   - 动态组件懒加载      (components/tool-loader.tsx)
 *
 * 新增工具步骤：
 *   1. 在此文件 TOOL_REGISTRY 数组中添加一条 ToolMeta
 *   2. 在 components/tools/ 下创建同名组件文件
 *   3. 在 components/tool-loader.tsx 的 TOOL_COMPONENTS 中注册动态导入
 *   4. 构建——Next.js 会自动预渲染该工具页面
 */

// ---------------------------------------------------------------------------
// 类型定义
// ---------------------------------------------------------------------------

/**
 * 工具运行时类型
 * - 'client'：纯浏览器端计算（WASM / Web Workers / 原生 API）
 * - 'edge'：依赖 Cloudflare Workers 边缘 API（functions/ 目录下的端点）
 */
export type ToolRuntime = 'client' | 'edge';

/**
 * 工具分类
 */
export type ToolCategory =
  | 'ai'
  | 'office'
  | 'quiz' // 趣味测评（置顶推荐）
  | 'crypto' // 加密与哈希
  | 'converter' // 转换器
  | 'encoder' // 编解码
  | 'formatter' // 格式化
  | 'generator' // 生成器
  | 'editor' // 编辑器（文档/代码编辑工作台）
  | 'media' // 图片/音视频处理
  | 'physics'; // 物理模拟与可视化

/**
 * 工具元数据接口
 *
 * 每个字段都是可序列化的纯数据，确保注册表不依赖任何 React 运行时。
 * 图标使用字符串名称而非组件引用，由 components/icon-resolver.tsx 解析。
 */
export interface ToolMeta {
  /** URL slug（唯一标识符），例如 'base64-codec' */
  id: string;
  /** 工具显示名称 */
  name: string;
  /** 一句话描述 */
  description: string;
  /** 分类，用于列表页分组 */
  category: ToolCategory;
  /** 搜索关键词，用于未来搜索功能 */
  keywords: string[];
  /** 图标名称（lucide-react 图标的字符串名，由 icon-resolver 解析） */
  icon: string;
  /** 组件路径（文档参考；实际加载由 tool-loader.tsx 的动态导入映射处理） */
  componentPath: string;
  /** 运行时：'client' = 浏览器端，'edge' = Cloudflare Workers 边缘 API */
  runtime: ToolRuntime;
}

// ---------------------------------------------------------------------------
// 分类配置
// ---------------------------------------------------------------------------

export const TOOL_CATEGORIES: Record<
  ToolCategory,
  { label: string; description: string }
> = {
  ai: { label: 'AI 内容处理', description: '整理生成的图标、文稿与图表，导出办公和分享格式。' },
  office: {
    label: 'PDF 与办公',
    description: 'PDF 页面处理、转图片和文本对比、去重与清洗',
  },
  quiz: {
    label: '趣味测评',
    description: 'MBTI 等人格与趣味心理测评工具，纯本地计算',
  },
  crypto: {
    label: '加密与哈希',
    description: '哈希计算、摘要生成等密码学相关工具',
  },
  converter: {
    label: '转换器',
    description: '二进制、八进制、十进制和十六进制互转',
  },
  encoder: {
    label: '编解码',
    description: 'Base64 与 URL 编码和解码',
  },
  formatter: {
    label: '格式化',
    description: '美化、压缩和校验 JSON',
  },
  generator: {
    label: '生成器',
    description: 'UUID、密码、Lorem 等内容生成工具',
  },
  editor: {
    label: '写作与编辑',
    description: '编辑 Markdown 文稿，统计字数与阅读时间',
  },
  media: {
    label: '图片与媒体',
    description: '压缩、裁剪、拼接、加水印、转 PDF、切图和制作证件照',
  },
  physics: {
    label: '技术实验',
    description: '体验物理引擎与浏览器后台计算',
  },
};

// ---------------------------------------------------------------------------
// 工具注册表
// ---------------------------------------------------------------------------

export const TOOL_REGISTRY: ToolMeta[] = [
  // --- 推荐工具（置顶展示）----------------------------------------------------
  {
    id: 'mbti-test',
    name: 'MBTI 人格测试',
    description: '极速版 20 题 / 精准版 60 题，纯本地运算的人格类型测评，附维度得分与报告',
    category: 'quiz',
    keywords: ['mbti', 'personality', 'test', 'psychology', '性格', '人格', '测试', '心理', '16型人格', 'MBTI'],
    icon: 'Brain',
    componentPath: '@/components/tools/mbti-test',
    runtime: 'client',
  },
  {
    id: 'sbti-test',
    name: 'SBTI 娱乐人格测试',
    description: '30 题三选一测出你的网络人格代号，15 维度 + 27 种人格（含 2 隐藏），纯娱乐向',
    category: 'quiz',
    keywords: ['sbti', 'entertainment', 'personality', 'test', 'meme', '娱乐', '人格', '测试', '玩梗', '网络人格', 'SBTI'],
    icon: 'Drama',
    componentPath: '@/components/tools/sbti-test',
    runtime: 'client',
  },

  // --- 编解码类 --------------------------------------------------------------
  {
    id: 'base64-codec',
    name: 'Base64 编解码',
    description: '文本与 Base64 之间的双向编解码，支持 UTF-8',
    category: 'encoder',
    keywords: ['base64', 'encode', 'decode', '编码', '解码', 'atob', 'btoa'],
    icon: 'Binary',
    componentPath: '@/components/tools/base64-codec',
    runtime: 'client',
  },
  {
    id: 'url-encoder',
    name: 'URL 编解码',
    description: 'URL 编码与解码，支持 encodeURIComponent / encodeURI 两种模式',
    category: 'encoder',
    keywords: ['url', 'uri', 'encode', 'decode', 'percent', '编码', '解码', '百分号编码'],
    icon: 'Link2',
    componentPath: '@/components/tools/url-encoder',
    runtime: 'client',
  },

  // --- 转换器类 --------------------------------------------------------------
  {
    id: 'word-counter',
    name: '字数统计器',
    description: '实时统计字符数、单词数、行数、句子数及预计阅读时间',
    category: 'editor',
    keywords: ['word', 'count', 'character', 'letter', '字数', '统计', '字数统计', 'zstj', 'zishutongji', '阅读时间'],
    icon: 'Type',
    componentPath: '@/components/tools/word-counter',
    runtime: 'client',
  },
  {
    id: 'base-converter',
    name: '进制转换器',
    description: '二进制 / 八进制 / 十进制 / 十六进制互转，支持 BigInt 超大整数',
    category: 'converter',
    keywords: ['base', 'binary', 'octal', 'decimal', 'hex', '进制', '二进制', '十六进制', 'bigint'],
    icon: 'ArrowLeftRight',
    componentPath: '@/components/tools/base-converter',
    runtime: 'client',
  },

  // --- 加密与哈希类 ----------------------------------------------------------
  {
    id: 'hash-generator',
    name: '哈希生成器',
    description: '使用 Web Worker 计算 SHA-1/256/384/512 哈希值，不阻塞 UI',
    category: 'crypto',
    keywords: ['hash', 'sha', 'sha256', 'sha512', 'digest', '哈希', '摘要', 'crypto'],
    icon: 'Hash',
    componentPath: '@/components/tools/hash-generator',
    runtime: 'client',
  },

  // --- 演示与基准 ------------------------------------------------------------
  {
    id: 'heavy-compute-demo',
    name: 'Web Worker 计算演示',
    description: '将大数组求和/排序/统计等重型计算卸载到后台 Worker，UI 保持流畅',
    category: 'physics',
    keywords: ['worker', 'web worker', 'wasm', 'compute', 'heavy', 'background', '计算', '后台', 'worker demo'],
    icon: 'Cpu',
    componentPath: '@/components/tools/heavy-compute-demo',
    runtime: 'client',
  },

  {
    id: 'excel-json',
    name: 'Excel 与 JSON 互转',
    description: '预览工作表与字段，双向转换 XLSX 和 JSON，保留长编号与前导零。',
    category: 'office',
    keywords: ['excel转json','json转excel','xlsx转json','json转xlsx','表格转换','excel to json','json to excel','xlsx'],
    icon: 'Columns2',
    componentPath: '@/components/tools/excel-json',
    runtime: 'client',
  },
  {
    id: 'pdf-merge',
    name: 'PDF 合并',
    description: '将多份 PDF 按指定顺序合并为一份，预览每份文件的页面。',
    category: 'office',
    keywords: ['pdf', '合并pdf', '合并', '拼接pdf', '多个pdf合并', 'merge', 'pdf合并工具'],
    icon: 'Files',
    componentPath: '@/components/tools/pdf-office',
    runtime: 'client',
  },
  {
    id: 'pdf-split',
    name: 'PDF 拆分',
    description: '逐页拆分 PDF，按页码范围分组，或提取指定页另存。',
    category: 'office',
    keywords: ['拆分pdf', '拆分', 'pdf分割', '分割pdf', '分拆', '拆页', '提取页面', 'pdf提取', 'split'],
    icon: 'Split',
    componentPath: '@/components/tools/pdf-office',
    runtime: 'client',
  },
  {
    id: 'pdf-a3-to-a4',
    name: 'PDF A3 转 A4',
    description: '把 A3 页面等比缩放为 A4，或将双页对开稿拆成两张 A4，其他尺寸保持不变。',
    category: 'office',
    keywords: ['a3转a4', 'a3转成a4', 'pdf缩印', 'a3缩印', 'a3拆分', 'a3一分为二', '对开', 'a3toa4', 'resize pdf', 'split a3', 'paper size'],
    icon: 'Files',
    componentPath: '@/components/tools/pdf-office',
    runtime: 'client',
  },
  {
    id: 'pdf-editor',
    name: 'PDF 编辑',
    description: '在 PDF 上添加文字、图片、高亮或手写签名，旋转和删除页面。',
    category: 'office',
    keywords: ['pdf编辑', 'pdf签名', '批注', '高亮', '填写', '加文字', '插入图片', '旋转', 'annotate', 'sign', 'edit pdf'],
    icon: 'PenLine',
    componentPath: '@/components/tools/pdf-editor',
    runtime: 'client',
  },
  {
    id: 'pdf-sort',
    name: 'PDF 排序',
    description: '拖动页面调整 PDF 页序，支持倒序排列和恢复原顺序。',
    category: 'office',
    keywords: ['pdf页面排序', 'pdf重排', 'pdf调序', 'pdf调整顺序', '排序', '调整页序', 'reorder', 'sort'],
    icon: 'ListOrdered',
    componentPath: '@/components/tools/pdf-office',
    runtime: 'client',
  },
  {
    id: 'pdf-delete',
    name: 'PDF 删页',
    description: '选择缩略图或输入页码，批量删除 PDF 页面并另存。',
    category: 'office',
    keywords: ['pdf删除页面', '删除pdf页面', 'pdf删除页', '删除页', 'pdf删除', '删页', '删除空白页', 'delete'],
    icon: 'FileMinus',
    componentPath: '@/components/tools/pdf-office',
    runtime: 'client',
  },
  {
    id: 'pdf-to-image',
    name: 'PDF 转图片',
    description: '把指定页面转换为 PNG 或 JPG，支持高清渲染和多页打包。',
    category: 'office',
    keywords: ['pdf转jpg', 'pdf转jpeg', 'pdf转png', 'pdf转图', 'pdf转照片', 'pdftojpg', 'pdftopng', 'pdf2jpg', 'pdf2png'],
    icon: 'FileImage',
    componentPath: '@/components/tools/pdf-office',
    runtime: 'client',
  },
  {
    id: 'text-diff',
    name: '文本对比',
    description: '按行对照两个版本的文本，标出新增、删除和行内变化。',
    category: 'office',
    keywords: ['文本比较', '文字对比', '文本差异', '文档对比', '字符串对比', '对比', 'diff', 'compare'],
    icon: 'Columns2',
    componentPath: '@/components/tools/text-office',
    runtime: 'client',
  },
  {
    id: 'text-dedupe',
    name: '文本去重',
    description: '按行去除重复内容，保留首次出现的顺序，可忽略大小写和首尾空格。',
    category: 'office',
    keywords: ['删除重复行', '去重', '去重复', '行去重', '字符串去重', '重复行', '去重工具', 'dedupe', 'unique'],
    icon: 'ListChecks',
    componentPath: '@/components/tools/text-office',
    runtime: 'client',
  },
  {
    id: 'text-clean',
    name: '文本清洗',
    description: '批量清理多余空格、空行和不可见字符，支持全角转半角。',
    category: 'office',
    keywords: ['清洗', '清理文本', '文本清理', '去空行', '去空格', '空白行', '全角转半角', '格式清理', 'clean', 'trim'],
    icon: 'Eraser',
    componentPath: '@/components/tools/text-office',
    runtime: 'client',
  },

  {
    id: 'text-to-speech',
    name: '文字转语音',
    description: '朗读文字、网页、文件或图片中的文字，按需生成 MP3。',
    category: 'ai',
    keywords: ['图片朗读', 'image to speech', '朗读', '网页朗读', '文字转音频', '语音合成', '听文章', 'tts', 'read aloud', 'url to audio', 'mp3', 'text to speech'],
    icon: 'Type',
    componentPath: '@/components/tools/text-to-speech',
    runtime: 'edge',
  },
  {
    id: 'markdown-to-word',
    name: 'Markdown 转 Word',
    description: '导出可编辑的 DOCX，保留标题、表格、列表、代码和内嵌图片。',
    category: 'ai',
    keywords: ['md转word', 'markdown转docx', 'md2word', 'AI报告', 'chatgpt', 'docx'],
    icon: 'PenLine',
    componentPath: '@/components/tools/markdown-editor',
    runtime: 'client',
  },
  {
    id: 'markdown-to-image',
    name: 'Markdown 转长图',
    description: '将 Markdown 文稿排版为一张高清 PNG 长图。',
    category: 'ai',
    keywords: ['md转长图', 'markdown转图片', 'md2png', 'markdown-to-png', 'AI长图'],
    icon: 'GalleryVertical',
    componentPath: '@/components/tools/markdown-editor',
    runtime: 'client',
  },
  {
    id: 'markdown-to-pdf',
    name: 'Markdown 转 PDF',
    description: '将 Markdown 文稿排版为自动分页的 A4 PDF。',
    category: 'ai',
    keywords: ['md转pdf', 'md2pdf', 'AI转pdf'],
    icon: 'FileImage',
    componentPath: '@/components/tools/markdown-editor',
    runtime: 'client',
  },
  {
    id: 'mermaid-preview',
    name: 'Mermaid 图表预览',
    description: '实时预览流程图、时序图等 Mermaid 图表，导出 PNG。',
    category: 'ai',
    keywords: ['mermaid流程图', '时序图', '甘特图', 'diagram', 'flowchart', 'sequence'],
    icon: 'Grid3X3',
    componentPath: '@/components/tools/mermaid-preview',
    runtime: 'client',
  },
  {
    id: 'icon-organizer',
    name: '图标批量整理',
    description: '批量统一图标尺寸、留白和文件名，打包下载透明 PNG。',
    category: 'ai',
    keywords: ['图标整理', '批量图标', '整理图标', '图标重命名', '图标缩放', 'AI图标', 'icons', 'batch', 'resize'],
    icon: 'Images',
    componentPath: '@/components/tools/icon-organizer',
    runtime: 'client',
  },
  {
    id: 'wechat-editor',
    name: '公众号排版',
    description: '将 Markdown 排成公众号文章，切换配色和字号，复制富文本。',
    category: 'ai',
    keywords: ['微信', '排版', '公众号', '富文本', 'wechat'],
    icon: 'PenLine',
    componentPath: '@/components/tools/wechat-editor',
    runtime: 'client',
  },
  {
    id: 'outline-to-ppt',
    name: '大纲转 PPT',
    description: '按 Markdown 标题自动分页，预览并导出可编辑的演示文稿。',
    category: 'ai',
    keywords: ['大纲', '幻灯片', 'ppt', 'pptx', 'slides'],
    icon: 'GalleryVertical',
    componentPath: '@/components/tools/outline-to-ppt',
    runtime: 'client',
  },
  {
    id: 'prompt-templates',
    name: '提示词模板',
    description: '选择会议纪要、周报等任务，填写读者和要求，生成可复用提示词。',
    category: 'ai',
    keywords: ['prompt', '提示词', '周报', '纪要', '模板'],
    icon: 'ListChecks',
    componentPath: '@/components/tools/prompt-templates',
    runtime: 'client',
  },
  {
    id: 'ai-text-cleaner',
    name: 'AI 文本清洗',
    description: '清理思考标签、多余空行和外层围栏，保留代码块并导出 Word。',
    category: 'ai',
    keywords: ['think', '清理', '文本清洗', 'cleanup'],
    icon: 'Eraser',
    componentPath: '@/components/tools/ai-text-cleaner',
    runtime: 'client',
  },
  {
    id: 'token-counter',
    name: 'Token 估算',
    description: '本地计算两种编码的 Token 数量，核对上下文预算。',
    category: 'ai',
    keywords: ['token', 'tiktoken', '分词', '上下文'],
    icon: 'Cpu',
    componentPath: '@/components/tools/token-counter',
    runtime: 'client',
  },
  // --- 图片与媒体类 ----------------------------------------------------------
  {
    id: 'image-compressor',
    name: '图片压缩与格式转换',
    description: '批量压缩到指定 KB，调整图片尺寸，转换 JPG、PNG 和 WebP。',
    category: 'media',
    keywords: ['image', 'compress', 'compressor', 'resize', 'webp', 'jpeg', 'png', 'canvas', '图片', '压缩', '格式转换', '缩放', '照片压缩', '压缩照片', '图片压缩', '改尺寸', '证件照压缩', 'jpg', 'tpys', 'tupianyasuo'],
    icon: 'Images',
    componentPath: '@/components/tools/image-compressor',
    runtime: 'client',
  },
  {
    id: 'icon-extractor',
    name: '图标提取器',
    description: '从白底截图拆出多个图标，去除背景，打包下载透明 PNG。',
    category: 'media',
    keywords: ['icon', 'extract', 'extractor', 'transparent', 'png', 'background', 'remove', 'connected', '图标', '提取', '抠图', '去背景', '透明', '分离', '提取图标', '拆图', 'tbtq', 'tubiaotiqu'],
    icon: 'Scissors',
    componentPath: '@/components/tools/icon-extractor',
    runtime: 'client',
  },

  {
    id: 'id-photo',
    name: '证件照制作',
    description: '制作一寸、二寸或自定义尺寸的证件照，支持纯色换底、指定 KB 和 6 寸排版。',
    category: 'media',
    keywords: [
      '证件照',
      '一寸',
      '二寸',
      '一寸照',
      '二寸照',
      '小一寸',
      '小二寸',
      '报名照',
      '照片换底',
      '证件照换底',
      '红底',
      '蓝底',
      '白底',
      '换背景',
      '换底色',
      '证件照排版',
      'idphoto',
      'zjz',
    ],
    icon: 'Contact',
    componentPath: '@/components/tools/image-studio',
    runtime: 'client',
  },
  {
    id: 'image-to-text',
    name: '图片转文字 OCR',
    description: '本地识别中英文截图和照片，校对后可朗读、转 MP3 或下载 TXT。',
    category: 'media',
    keywords: ['ocr', '图片转音频', '图片转mp3', 'image to mp3','识别文字','图片识别','文字识别','拍照识字','截图转文字','图转文','长截图','提取文字','照片转文字','image to text','screenshot to text','chinese ocr','tupianzhuanwenzi'],
    icon: 'ScanText',
    componentPath: '@/components/tools/image-reader',
    runtime: 'client',
  },
  {
    id: 'background-remover',
    name: '图片背景移除',
    description: '一键识别主体，取色去底，画笔修边，导出透明或纯色背景 PNG。',
    category: 'media',
    keywords: ['抠图', '去背景', '背景透明', '换底', '去白底', '透明png', 'remove background', 'cutout'],
    icon: 'Eraser',
    componentPath: '@/components/tools/background-remover',
    runtime: 'client',
  },
  {
    id: 'image-crop',
    name: '图片裁剪',
    description: '按比例或自定义像素裁剪照片，拖动取景，导出 JPG 或 PNG。',
    category: 'media',
    keywords: ['裁剪', '裁切', '剪裁', '截图', '图片剪裁', '照片裁剪', '方形', '头像', 'crop', 'tpcj'],
    icon: 'Crop',
    componentPath: '@/components/tools/image-studio',
    runtime: 'client',
  },
  {
    id: 'image-stitch',
    name: '图片拼接',
    description: '多张图片横向或纵向拼成长图，可调顺序、间距和背景色。',
    category: 'media',
    keywords: [
      '拼接',
      '拼图',
      '合并图片',
      '拼长图',
      '长图',
      '长截图',
      '图片合并',
      '照片拼接',
      'stitch',
      'merge',
      'tppj',
    ],
    icon: 'GalleryVertical',
    componentPath: '@/components/tools/image-studio',
    runtime: 'client',
  },
  {
    id: 'image-watermark',
    name: '图片加水印',
    description: '为单张或多张图片添加文字水印，可调颜色、透明度、角度及排列方式。',
    category: 'media',
    keywords: ['图片水印', '批量水印', '文字水印', '加水印', '平铺水印', '水印', 'watermark'],
    icon: 'Stamp',
    componentPath: '@/components/tools/image-studio',
    runtime: 'client',
  },
  {
    id: 'image-to-pdf',
    name: '图片转 PDF',
    description: '将 JPG、PNG、WebP 按顺序合并为 PDF，可设置纸张、方向和页边距。',
    category: 'media',
    keywords: [
      '照片转pdf',
      'jpg转pdf',
      'png转pdf',
      'webp转pdf',
      '图片合并pdf',
      '合并为pdf',
      '图片生成pdf',
      'pdf',
      'jpg2pdf',
      'imagetopdf',
    ],
    icon: 'FileImage',
    componentPath: '@/components/tools/image-studio',
    runtime: 'client',
  },
  {
    id: 'image-split',
    name: '批量切图',
    description: '按行列网格切分图片，支持九宫格、文件命名和 ZIP 批量下载。',
    category: 'media',
    keywords: ['AI图片自动切图', 'AI切图', '网格切图',
      '切图',
      '图片切割',
      '图片分割',
      '切割',
      '切片',
      '拆分图片',
      '网格切图',
      '九宫格',
      '朋友圈九宫格',
      'split',
      'grid',
    ],
    icon: 'Grid3X3',
    componentPath: '@/components/tools/image-studio',
    runtime: 'client',
  },

  // --- 物理模拟类 ------------------------------------------------------------
  {
    id: 'physics-configurator',
    name: 'Matter.js 物理配置器',
    description: '可视化调整摩擦/弹性/密度/重力，实时观察物体物理行为，导出 JSON 配置',
    category: 'physics',
    keywords: ['matter.js', 'matter', 'physics', 'simulation', 'friction', 'restitution', 'density', 'gravity', '物理', '模拟', '弹性', '摩擦', '重力', '碰撞', 'canvas'],
    icon: 'Atom',
    componentPath: '@/components/tools/physics-configurator',
    runtime: 'client',
  },

  // --- 格式化类 --------------------------------------------------------------
  {
    id: 'html-preview',
    name: 'HTML 在线预览',
    description: '在隔离窗口实时查看 HTML 和 CSS，切换手机宽度并下载源码。',
    category: 'formatter',
    keywords: ['html','html预览','网页预览','html在线运行','html preview','css','sandbox'],
    icon: 'Braces',
    componentPath: '@/components/tools/html-preview',
    runtime: 'client',
  },
  {
    id: 'json-formatter',
    name: 'JSON 格式化',
    description: 'JSON 美化 / 压缩 / 校验，支持 2/4 空格与 Tab 缩进，实时错误提示',
    category: 'formatter',
    keywords: ['json', 'format', 'beautify', 'minify', 'pretty', 'validate', 'parse', '格式化', '美化', '压缩', '校验', '缩进'],
    icon: 'Braces',
    componentPath: '@/components/tools/json-formatter',
    runtime: 'client',
  },

  // --- 编辑器类 --------------------------------------------------------------
  {
    id: 'markdown-editor',
    name: 'Markdown 编辑器',
    description: '本地优先的 Markdown 工作台：新建/打开/编辑/实时预览/标题目录/导入导出，自动保存，内容不出浏览器',
    category: 'editor',
    keywords: ['markdown', 'md', 'editor', '编辑器', '写作', '预览', '笔记', '文档', '导出'],
    icon: 'PenLine',
    componentPath: '@/components/tools/markdown-editor',
    runtime: 'client',
  },
];

// ---------------------------------------------------------------------------
// 查询辅助函数
// ---------------------------------------------------------------------------

/** 按 id (slug) 获取单个工具元数据 */
export function getToolById(id: string): ToolMeta | undefined {
  return TOOL_REGISTRY.find((t) => t.id === id);
}

/** 获取所有已注册工具 */
export function getAllTools(): ToolMeta[] {
  return TOOL_REGISTRY;
}

/** 按分类分组 */
export function getToolsByCategory(): Record<ToolCategory, ToolMeta[]> {
  const grouped = {} as Record<ToolCategory, ToolMeta[]>;
  for (const key of Object.keys(TOOL_CATEGORIES) as ToolCategory[]) {
    grouped[key] = TOOL_REGISTRY.filter((t) => t.category === key);
  }
  return grouped;
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');
}

function match(query: string, value: string) {
  const text = normalize(value);
  if (query === text) return 100;
  if (text.startsWith(query)) return 75;
  if (text.includes(query)) return 50;
  // 允许省略工具名中的部分字，如“图压”。不跨字段拼接。
  let index = 0;
  for (const c of text) if (c === query[index]) index++;
  return index === query.length ? 10 : 0;
}

export function searchTools(query: string): ToolMeta[] {
  const q = normalize(query);
  if (!q) return TOOL_REGISTRY;
  const imageIntent = /^(jpe?g|png|webp)(转|to|→)(jpe?g|png|webp)$/.test(q)
    || /^(图片|照片)?(压缩到?)?\d+(kb|mb)(以内)?$/.test(q);
  return TOOL_REGISTRY.map(tool => ({
    tool,
    score: Math.max(
      imageIntent && tool.id === 'image-compressor' ? 150 : 0,
      match(q, tool.name) * 1.25,
      ...[tool.id, ...(aliases[tool.id] || []), ...tool.keywords].map(field => match(q, field)),
      match(q, TOOL_CATEGORIES[tool.category].label) * 0.4,
      normalize(tool.description).includes(q) ? 15 : 0,
    ),
  })).filter(row => row.score > 0).sort((a, b) => b.score - a.score).map(row => row.tool);
}
