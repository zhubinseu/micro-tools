import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  ExternalHyperlink,
  type IRunOptions,
} from 'docx';

type Inline = ImageRun | TextRun | ExternalHyperlink;
function runs(node: Node, style: IRunOptions = {}): Inline[] {
  if (node.nodeType === Node.TEXT_NODE) return [new TextRun({ ...style, text: node.textContent || '' })];
  if (!(node instanceof HTMLElement)) return [];
  if (node instanceof HTMLImageElement) {
    const scale = Math.min(600 / node.naturalWidth, 780 / node.naturalHeight, 1);
    const width = Math.max(1, Math.round(node.naturalWidth * scale)),
      height = Math.max(1, Math.round(node.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = width * 2;
    c.height = height * 2;
    c.getContext('2d')!.drawImage(node, 0, 0, c.width, c.height);
    return [
      new ImageRun({
        type: 'png',
        data: Uint8Array.from(atob(c.toDataURL().split(',')[1]), (v) => v.charCodeAt(0)),
        transformation: { width, height },
      }),
    ];
  }
  if (node.tagName === 'BR') return [new TextRun({ break: 1 })];
  if (node instanceof HTMLInputElement) return [new TextRun(node.checked ? '☑ ' : '☐ ')];
  if (node.tagName === 'STRONG' || node.tagName === 'TH') style = { ...style, bold: true };
  if (node.tagName === 'EM') style = { ...style, italics: true };
  if (node.tagName === 'DEL') style = { ...style, strike: true };
  if (node.tagName === 'CODE') style = { ...style, font: 'Consolas', color: '334E88' };
  const children = Array.from(node.childNodes).flatMap((n) => runs(n, style));
  if (node instanceof HTMLAnchorElement && /^(https?:|mailto:)/i.test(node.getAttribute('href') || ''))
    return [new ExternalHyperlink({ link: node.href, children })];
  return children;
}
const headings = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];
function blocks(parent: Element, depth = 0): (Paragraph | Table)[] {
  const result: (Paragraph | Table)[] = [];
  for (const el of Array.from(parent.children)) {
    if (el instanceof HTMLTableElement) {
      result.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: Array.from(el.rows).map(
            (row, i) =>
              new TableRow({
                tableHeader: i === 0,
                children: Array.from(row.cells).map(
                  (cell) =>
                    new TableCell({
                      shading: i === 0 ? { fill: 'E4EBFA' } : undefined,
                      children: [new Paragraph({ children: runs(cell) })],
                    }),
                ),
              }),
          ),
        }),
      );
      result.push(new Paragraph(''));
    } else if (el.tagName === 'PRE') {
      for (const text of (el.textContent || '').split('\n'))
        result.push(
          new Paragraph({
            shading: { fill: 'F1F5F9' },
            children: [new TextRun({ font: 'Consolas', size: 20, text })],
          }),
        );
    } else if (el.tagName === 'BLOCKQUOTE') result.push(...blocks(el, depth + 1));
    else if (el.tagName === 'UL' || el.tagName === 'OL') {
      let index = Number(el.getAttribute('start') || 1);
      for (const li of Array.from(el.children)) {
        const nested = Array.from(li.children).filter((n) => n.matches('ul,ol'));
        const children: Inline[] = [new TextRun(el.tagName === 'UL' ? '• ' : index++ + '. ')];
        for (const n of Array.from(li.childNodes)) {
          if (n instanceof Element && nested.includes(n)) continue;
          if (n instanceof HTMLParagraphElement && children.length > 1)
            children.push(new TextRun({ break: 1 }));
          children.push(...runs(n));
        }
        result.push(new Paragraph({ children, indent: { left: 360 * (depth + 1), hanging: 270 } }));
        for (const list of nested) {
          const container = document.createElement('div');
          container.append(list.cloneNode(true));
          result.push(...blocks(container, depth + 1));
        }
      }
    } else {
      const heading = headings[Number(el.tagName.slice(1)) - 1];
      result.push(
        new Paragraph({
          heading,
          keepNext: !!heading,
          indent: { left: 360 * depth },
          spacing: { after: 140 },
          children: el.tagName === 'HR' ? [new TextRun('────────────')] : runs(el),
        }),
      );
    }
  }
  return result;
}
export function word(root: HTMLElement) {
  return Packer.toBlob(new Document({ creator: 'Bayaba', sections: [{ children: blocks(root) }] }));
}
