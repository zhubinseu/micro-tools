import { parse } from 'lossless-json';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { LocalizedError } from './localized-error';
import type { Cell, Worksheet } from 'exceljs';

type Value = string | number | boolean | null;
export type Grid = { fields: string[]; rows: Value[][] };
const limit = '最多 10000 行、100 列、10 万个单元格，每格不超过 32767 个字符。';
function check(n: number, m: number) {
  if (n > 10000 || m > 100 || m * n > 100000) throw new LocalizedError(limit);
}
function long(value: string) {
  return (
    value.replace(/e.*$/i, '').replace(/\D/g, '').replace(/^0+/, '').length > 15 ||
    !Number.isFinite(+value)
  );
}
function normalize(value: Value, keep: boolean) {
  if (typeof value !== 'string') return value;
  if (value.length > 32767) throw new LocalizedError(limit);
  if (!keep && value.replace(/^-/, '').length <= 15 && /^-?\d+$/.test(value) && !long(value))
    return Number(value);
  return value;
}
export function fromJSON(source: string, keep: boolean): Grid {
  if (source.length > 4e6) throw new LocalizedError(limit);
  const data = parse(source, null, (raw: string) => (long(raw) ? raw : Number(raw)));
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.some((row) => !row || Array.isArray(row) || typeof row !== 'object')
  )
    throw new LocalizedError('请输入非空的 JSON 对象数组。');
  const fields = [...new Set(data.flatMap((row) => Object.keys(row)))];
  check(data.length, fields.length);
  if (!fields.length || fields.some((k) => !k.trim() || k.length > 32767))
    throw new LocalizedError('字段名不能为空。');
  const rows = data.map((row) =>
    fields.map((key) => {
      const v = Object.hasOwn(row, key) ? row[key] : null;
      return normalize(v !== null && typeof v === 'object' ? JSON.stringify(v) : v, keep);
    }),
  );
  return { fields, rows };
}
export async function toExcel(grid: Grid) {
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();
  const sheet = wb.addWorksheet('Data', { views: [{ state: 'frozen', ySplit: 1 }] });
  const header = sheet.addRow(grid.fields);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
  sheet.columns.forEach((column, i) => {
    column.width = Math.min(50, Math.max(18, grid.fields[i].length + 4));
  });
  for (const row of grid.rows) {
    const added = sheet.addRow(row);
    added.eachCell((cell) => {
      if (typeof cell.value === 'string') cell.numFmt = '@';
    });
  }
  return new Blob([await wb.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

// Preserve raw numeric literals before the workbook reader coerces them to doubles.
export async function readBook(file: File) {
  const invalid = '请选择 5 MB 以内、未加密的 XLSX 文件。';
  if (file.size > 5e6 || !file.name.toLowerCase().endsWith('.xlsx')) throw new LocalizedError(invalid);
  let bytes = 0,
    count = 0;
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      bytes += entry.originalSize;
      if (bytes > 24e6 || ++count > 800) throw new LocalizedError(limit);
      return true;
    },
  });
  if (!parts['xl/workbook.xml']) throw new LocalizedError(invalid);
  for (const key of Object.keys(parts)) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/i.test(key)) continue;
    const raw = strFromU8(parts[key]);
    if ((raw.match(/<c\s/g) || []).length > 100100 || /<mergeCell\s/.test(raw))
      throw new LocalizedError('请先取消合并单元格，并检查工作表大小。');
    parts[key] = strToU8(
      raw.replace(/<c\b([^<>]*?)>\s*<v>(-?\d{16,})<\/v>\s*<\/c>/g, (all, props, digits) => {
        if (/\bt=/.test(props) && !/\bt="n"/.test(props)) return all;
        return '<c' + props.replace(/\bt="n"/, '') + ' t="inlineStr"><is><t>' + digits + '</t></is></c>';
      }),
    );
  }
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();
  await wb.xlsx.load(zipSync(parts, { level: 0 }).buffer as ArrayBuffer);
  if (!wb.worksheets.length) throw new LocalizedError(invalid);
  return wb.worksheets;
}

function cellValue(cell: Cell, keep: boolean): Value {
  const value = cell.formula ? cell.result : cell.value;
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === 'number' &&
    keep &&
    /^0{2,100}$/.test(cell.numFmt || '') &&
    Number.isInteger(value) &&
    value >= 0
  )
    return String(value).padStart(cell.numFmt.length, '0');
  if (typeof value === 'object') return cell.formula ? null : cell.text;
  return normalize(value, keep);
}
export function fromSheet(sheet: Worksheet, keep: boolean): Grid {
  check(sheet.rowCount - 1, sheet.columnCount);
  const header = sheet.getRow(1);
  const fields = Array.from({ length: sheet.columnCount }, (_, i) => header.getCell(i + 1).text);
  if (!fields.length || fields.some((f) => !f.trim()) || new Set(fields).size !== fields.length)
    throw new LocalizedError('请在第一行填写非空且不重复的列名。');
  const rows: Value[][] = [];
  sheet.eachRow((row, i) => {
    if (i === 1) return;
    const values = fields.map((_, j) => cellValue(row.getCell(j + 1), keep));
    if (values.some((v) => v !== null)) rows.push(values);
  });
  return { fields, rows };
}
export function toJSON(grid: Grid) {
  return JSON.stringify(
    grid.rows.map((row) => Object.fromEntries(grid.fields.map((key, i) => [key, row[i]]))),
    null,
    2,
  );
}
