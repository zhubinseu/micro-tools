import { TOOL_REGISTRY } from '@/lib/registry';
import { english } from '@/lib/locale';
export type Section = 'categories' | 'solutions' | 'guides';
export type Topic = {
  section: Section;
  slug: string;
  title: string;
  description: string;
  steps: string[];
  category?: string;
  tools?: string[];
};
export const topics: Topic[] = [
  {
    section: 'categories',
    slug: 'image',
    title: '图片处理工具',
    description: '从拍摄原图到提交文件，按尺寸、格式和用途选择工具。',
    steps: [
      '需要改变画面范围时先裁剪，只限制文件大小时直接压缩。',
      '拆分素材时，规则排列选网格切图，间距不一的白底图标选图标提取。',
      '需要提交多页扫描件时，把处理后的照片按页序合成 PDF。',
    ],
    category: 'media',
  },
  {
    section: 'categories',
    slug: 'pdf',
    title: 'PDF 与办公工具',
    description: '整理扫描件、调整打印纸型、转换电子表格，或逐行比较两个版本的文本。',
    steps: [
      '来自多个文件的页面先合并，再统一调整页序。',
      '提取整页用 PDF 拆分。把一张双页试卷切成两张时，使用 A3 转 A4。',
      '校对名单时先保留一份原文，去重和清洗后再对比改动。',
    ],
    category: 'office',
  },
  {
    section: 'categories',
    slug: 'ai',
    title: 'AI 内容处理工具',
    description: '从提示词模板、Token 估算到文稿清洗、公众号排版和幻灯片导出，在浏览器中整理 AI 内容。',
    steps: [
      '清洗回答后可直接排版或导出 Word。演示文稿用二级标题分隔各页。',
      '发送到群聊时用长图，先检查复杂表格在手机上的可读性。',
      '流程图需要单独渲染，先在 Mermaid 中检查语法，再导出图片。',
    ],
    category: 'ai',
  },
  {
    section: 'solutions',
    slug: 'registration-photo',
    title: '报名照片处理助手',
    description: '准备电子报名照时，先确认宽高、底色、格式和文件大小四项要求。',
    steps: [
      '例如要求 295 × 413 像素、白底 JPG、200 KB 以内，先在证件照工具设置宽高和背景。',
      '放大查看耳朵和发丝边缘。若原图杂乱，先裁掉无关区域，再导入裁好的文件。',
      '在单张 JPG 设置上限，检查导出尺寸。已有合规照片只需减小体积时，直接压缩并保留像素。',
    ],
    tools: ['id-photo', 'image-crop', 'image-compressor'],
  },
  {
    section: 'solutions',
    slug: 'exam-paper-printing',
    title: '试卷打印与页序整理',
    description: '把双页试卷变成适合家用打印机的 A4 文件，按需要调整答案页和题目顺序。',
    steps: [
      '检查原稿中线。每侧都是独立页面时对半拆分，几何图跨线时选整页缩放。',
      '打开导出文件，按印刷页码核对。装订稿的第一页可能与末页并排，可在排序工具中重新排列。',
      '若第 7、8 页是答案，只提取前 6 页供练习。先单面试印，检查边缘和字号。',
    ],
    tools: ['pdf-a3-to-a4', 'pdf-sort', 'pdf-split'],
  },
  {
    section: 'solutions',
    slug: 'ai-document-export',
    title: 'AI 报告导出与分享',
    description: '将同一份 Markdown 报告整理成可编辑文档、打印稿和手机阅读版。',
    steps: [
      '保留原始 .md 文件。在预览中检查标题层级、数字和表格，先导出可编辑的 DOCX。',
      '若有 Mermaid 代码，单独生成 PNG，再将本地图片插入文稿，避免交付一段源码。',
      '定稿后导出 PDF 核对分页，另存长图分享。不同工具间请自行保存和打开导出文件。',
    ],
    tools: ['markdown-to-word', 'mermaid-preview', 'markdown-to-pdf', 'markdown-to-image'],
  },
  {
    section: 'guides',
    slug: 'split-a3-pdf',
    title: '如何把一张 A3 试卷打印成两张 A4？',
    description: '以左右两页并排的横向试卷为例，比较拆分与缩放的输出，避免打印时字号过小。',
    steps: [
      '先用示例验证。整页缩放会把原来的两栏同时放在一张横向 A4 上，适合快速浏览。',
      '切换对半拆分。左侧成为第一张竖向 A4，右侧成为第二张。检查中间的题号、图形是否切断。',
      '下载后在打印窗口选 A4、每张纸一页。若结果仍是单页，核实源文件纸型是否确实为 A3，普通扫描图片可能只是一张 A4。',
    ],
    tools: ['pdf-a3-to-a4'],
  },
  {
    section: 'guides',
    slug: 'photo-under-200kb',
    title: '怎样将报名照片压到 200 KB 以内并保持像素？',
    description: '先保持宽高，再通过格式与画质控制文件大小。用结果栏判断是否符合报名页面要求。',
    steps: [
      '记下原图宽高。选择原始尺寸，设置每张上限 200 KB，关闭自动缩小。',
      '若允许 JPG，优先用它压缩照片。照片有透明底时，先确认转白底是否符合要求。',
      '比较导出宽高和实际字节数。若仍超限且像素不能变，尝试背景更简单的原片，避免反复压缩同一张 JPG。',
    ],
    tools: ['image-compressor'],
  },
  {
    section: 'guides',
    slug: 'chatgpt-to-word',
    title: '如何把 ChatGPT 回答导出为可编辑的 Word 表格？',
    description: '用 Markdown 源码保留表格结构，排查粘贴后只剩竖线和纯文本的问题。',
    steps: [
      '复制含表头、分隔行和数据行的源码。若只有对齐用的空格，请先让模型按 Markdown 表格重新输出。',
      '检查表头下方是否有类似 | --- | --- | 的分隔行。每一行都应独占一行，表格前留一个空行。',
      '预览中出现单元格后再下载 Word，修改一个数值并另存。过宽的表格可在 Word 中调整列宽或改为横向页面。',
    ],
    tools: ['markdown-to-word'],
  },
];
export const sectionName = { categories: '工具分类', solutions: '场景专题', guides: '使用教程' };
export function topicPath(t: Topic) {
  return (english ? '/en' : '') + '/' + t.section + '/' + t.slug + '/';
}
export function topicTools(t: Topic) {
  return t.category
    ? TOOL_REGISTRY.filter((tool) => tool.category === t.category)
    : (t.tools ?? []).map((id) => {
        const tool = TOOL_REGISTRY.find((x) => x.id === id);
        if (!tool) throw Error(id);
        return tool;
      });
}
export function categoryPath(category: string) {
  const t = topics.find((item) => item.category === category);
  return t ? topicPath(t) : `/tools/#${category}`;
}
