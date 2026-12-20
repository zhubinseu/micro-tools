'use client';
import { useState } from 'react';
import { columns, panel, field, TextResult, hint } from './writing';
import { useToolAction } from '@/hooks/use-tool-action';
const recipes = [
  ['会议纪要', '整理议题、决议和分歧。用表格列出行动项、负责人和截止日期。'],
  ['工作周报', '按成果、量化影响、风险和下周计划组织周报，突出需要协调的事项。'],
  ['演示大纲', '使用一级 Markdown 标题写封面，二级标题划分页，每页最多四个要点。'],
  ['公众号文章', '拟三个标题，用具体场景开篇，分节展开，结尾给出可执行建议。'],
  ['双语翻译', '在中英文之间互译，按段对照，保留专有名词、数字和格式，附术语表。'],
  ['需求分析', '提炼用户故事、业务规则和异常分支，为每条需求写出可验证的验收条件。'],
];
export default function Prompts() {
  const [index, set] = useState(0);
  const [audience, who] = useState('');
  const [rules, limit] = useState('');
  const [data, edit] = useState('');
  const value = [
    recipes[index][1],
    audience.trim() && '目标读者' + ': ' + audience,
    rules.trim() && '附加要求' + ': ' + rules,
    '仅使用所给事实，缺失信息标注待确认。',
    '参考材料' + '\n' + (data.trim() || '[在此粘贴材料]'),
  ]
    .filter(Boolean)
    .join('\n\n');
  useToolAction('prompt-templates', data + audience + rules, false, String(index));
  return (
    <div className={columns}>
      <section className={panel}>
        <label className="block">
          任务模板
          <select className={field} value={index} onChange={(e) => set(+e.target.value)}>
            {recipes.map(([title], i) => (
              <option value={i} key={title}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          目标读者
          <input className={field} value={audience} onChange={(e) => who(e.target.value)} />
        </label>
        <label className="block">
          附加要求
          <input
            className={field}
            placeholder="语气、篇幅、输出格式"
            value={rules}
            onChange={(e) => limit(e.target.value)}
          />
        </label>
        <label className="block">
          参考材料
          <textarea rows={6} className={field} value={data} onChange={(e) => edit(e.target.value)} />
        </label>
      </section>
      <section className={panel}>
        <h2>提示词预览</h2>
        <TextResult id="prompt-templates" value={value} />
        <p className={hint}>复制后自行粘贴到模型中，发送前请检查敏感信息。</p>
      </section>
    </div>
  );
}
