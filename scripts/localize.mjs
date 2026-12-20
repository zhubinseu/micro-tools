// Compile a second set of static routes. Only source literals are translated.
// The client never loads the catalogue or processes user content for translation.
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';

const en = JSON.parse(fs.readFileSync('i18n/en.json', 'utf8'));
const missing = new Map();
const sources = new Map();
const aliases = {};

function compile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const ast = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  const edits = [];
  function visit(node) {
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(ast) === 'keywords' &&
      file === 'lib/registry.ts'
    )
      return;
    // Index both names while retaining the original search synonyms in both locales.
    if (file === 'lib/registry.ts' && ts.isObjectLiteralExpression(node)) {
      const field = (name) =>
        node.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(ast) === name)
          ?.initializer?.text;
      const id = field('id');
      const name = field('name');
      if (id && name) aliases[id] = [name, en[name] ?? name];
    }
    const jsx = ts.isJsxText(node);
    const part = ts.isTemplateLiteralToken(node) && !ts.isNoSubstitutionTemplateLiteral(node);
    if (jsx || part || ts.isStringLiteralLike(node)) {
      const raw = node.getText(ast);
      const value = jsx ? raw : node.text;
      const key = value.trim();
      let out = value;
      if (/[\p{Script=Han}，。！？：、（）]/u.test(key)) {
        if (!Object.hasOwn(en, key)) {
          if (!missing.has(key)) missing.set(key, file);
        } else out = value.replace(key, () => en[key]);
      } else if (/^@\/(lib|components|hooks)(\/|$)/.test(value)) {
        out = value.replace('@/', '@/generated/en/');
      } else if (value === '/' && file === 'lib/seo.ts' && ts.isParameter(node.parent)) {
        out = '/en/';
      } else if (
        /^(navigate:)?\/tools(\/|$)/.test(value) ||
        (value === '/' && ts.isJsxAttribute(node.parent) && node.parent.name.getText(ast) === 'href') ||
        value === 'navigate:/'
      ) {
        out = value.replace('/', '/en/');
      } else if (value === 'zh_CN') out = 'en_US';
      else if (value === 'zh-CN') out = 'en';
      if (out !== value) {
        let replacement = JSON.stringify(out);
        if (jsx) replacement = '{' + replacement + '}';
        else if (part || ts.isNoSubstitutionTemplateLiteral(node)) {
          const end = ts.isTemplateHead(node) || ts.isTemplateMiddle(node) ? 2 : 1;
          replacement = raw[0] + out.replace(/[\x60\\$]/g, '\\$&') + raw.slice(-end);
        } else if (ts.isJsxAttribute(node.parent)) replacement = '{' + replacement + '}';
        edits.push([node.getStart(ast), node.end, replacement]);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return edits.reverse().reduce((text, [a, b, s]) => text.slice(0, a) + s + text.slice(b), src);
}

for (const dir of ['app/(zh)', 'components', 'lib', 'hooks', 'workers']) {
  for (const item of fs.readdirSync(dir, { recursive: true }).sort()) {
    if (!/\.tsx?$/.test(item)) continue;
    const output = dir === 'app/(zh)' ? 'app/en' : 'generated/en/' + dir;
    sources.set(path.join(output, item), compile(path.join(dir, item)));
  }
}
if (missing.size) {
  for (const [key, file] of missing) console.error(file, JSON.stringify(key));
  throw Error('Missing English translations: ' + missing.size);
}
sources.set('generated/en/search.json', JSON.stringify(aliases));
for (const [dest, text] of sources) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (!fs.existsSync(dest) || fs.readFileSync(dest, 'utf8') !== text) fs.writeFileSync(dest, text);
}
