import { diffArrays } from 'diff';

export type TextMode = 'text-diff' | 'text-dedupe' | 'text-clean';
export const defaults = {
  trim: true,
  fold: false,
  empty: true,
  spaces: true,
  blank: false,
  width: false,
  invisible: false,
};
export type Options = typeof defaults;
export function lines(text: string) {
  return text ? text.replace(/\r\n?/g, '\n').split('\n') : [];
}

export function transform(source: string, mode: TextMode, opt: Options) {
  const seen = new Set<string>();
  const output: string[] = [];
  let duplicates = 0,
    removed = 0;
  for (let value of lines(source)) {
    if (mode === 'text-clean') {
      if (opt.width)
        value = value
          .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
          .replace(/　/g, ' ');
      if (opt.invisible) value = value.replace(/[\u200b\u2060\ufeff]/g, '');
      if (opt.spaces) value = value.replace(/[ \t\u00a0]+/g, ' ');
      if (opt.trim) value = value.trim();
    }
    const key = opt.trim ? value.trim() : value;
    if (
      !key.trim() &&
      (opt.empty ||
        (opt.blank && mode === 'text-clean' && output.length > 0 && !output[output.length - 1].trim()))
    ) {
      removed++;
      continue;
    }
    if (mode === 'text-dedupe') {
      const token = opt.fold ? key.toLowerCase() : key;
      if (seen.has(token)) {
        duplicates++;
        continue;
      }
      seen.add(token);
    }
    output.push(value);
  }
  return { result: output.join('\n'), duplicates, removed, count: output.length };
}

export type Row = { left?: string; right?: string; a?: number; b?: number; changed: boolean };
export function compare(left: string, right: string, opt: Options) {
  const a = lines(left),
    b = lines(right);
  const normalize = (v: string) => {
    let key = opt.trim ? v.trim() : v;
    return opt.fold ? key.toLowerCase() : key;
  };
  if (a.length + b.length > 20000 || left.length + right.length > 400000) return null;
  const changes = diffArrays(a.map(normalize), b.map(normalize), { timeout: 250, maxEditLength: 3000 });
  if (!changes) return null;
  let x = 0,
    y = 0,
    added = 0,
    deleted = 0,
    edited = 0;
  const rows: Row[] = [];
  for (let i = 0; i < changes.length; ) {
    const current = changes[i];
    if (!current.added && !current.removed) {
      for (let j = 0; j < current.value.length; j++)
        rows.push({ left: a[x], right: b[y], a: ++x, b: ++y, changed: false });
      i++;
      continue;
    }
    let plus = 0,
      minus = 0;
    while (i < changes.length && (changes[i].added || changes[i].removed)) {
      const chunk = changes[i++];
      if (chunk.added) plus += chunk.value.length;
      else minus += chunk.value.length;
    }
    edited += Math.min(plus, minus);
    added += Math.max(0, plus - minus);
    deleted += Math.max(0, minus - plus);
    for (let j = 0; j < Math.max(plus, minus); j++) {
      const row: Row = { changed: true };
      if (j < minus) {
        row.left = a[x];
        row.a = ++x;
      }
      if (j < plus) {
        row.right = b[y];
        row.b = ++y;
      }
      rows.push(row);
    }
  }
  return { rows, added, deleted, edited };
}

// Mark the changed middle of a pair of lines without splitting surrogate pairs.
export function segments(value: string, other?: string) {
  if (other === undefined) return ['', value, ''];
  const a = Array.from(value),
    b = Array.from(other);
  let start = 0,
    suffix = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (
    suffix < Math.min(a.length, b.length) - start &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  )
    suffix++;
  return [
    a.slice(0, start).join(''),
    a.slice(start, a.length - suffix).join(''),
    a.slice(a.length - suffix).join(''),
  ];
}
