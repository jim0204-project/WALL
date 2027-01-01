import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { bump, leaks, message, notesOf, staleDocs } from './release.mjs';

it('提高版本號', () => {
  expect([bump('1.2.9'), bump('1.2.9', 'minor'), bump('1.2.9', 'major')]).toEqual(['1.2.10', '1.3.0', '2.0.0']);
});
it('擋下不能公開的內容', () => {
  expect(leaks(['src/a.ts'], '+const a = 1')).toEqual([]);
  expect(leaks(['.dev.vars', 'x/.env.local', '家.wall'], '')).toHaveLength(3);
  expect(leaks(['a.md'], `+https://wall.${'someone'}.workers.dev`)).toHaveLength(1);
  expect(leaks(['a.md'], `-https://wall.${'someone'}.workers.dev`)).toHaveLength(0);
  expect(leaks(['a.md'], `+ghp_${'a'.repeat(36)}`)).toHaveLength(1);
});
it('分開中文與英文說明', () => {
  expect(notesOf(['改了甲', '改了乙', '--minor', '--en', 'A', 'B'])).toEqual({ notes: ['改了甲', '改了乙'], en: ['A', 'B'] });
  expect(notesOf(['--dry'])).toEqual({ notes: [], en: [] });
});
it('有新功能時中英文介紹都要改過', () => {
  expect(staleDocs(['src/a.ts'], '')).toEqual([]);
  expect(staleDocs(['README.md', 'src/a.ts'], 'minor')).toEqual(['README.en.md']);
  expect(staleDocs(['README.md', 'README.en.md'], 'major')).toEqual([]);
});
it('改版紀錄寫兩種語言', () => {
  expect(message('1.0.1', ['甲', '乙'], ['A', 'B'], 'T')).toBe('1.0.1: 甲; 乙\n\nA; B\n\nT');
});
it('GitHub 說明的中英文段落、項目與圖片一樣多', () => {
  const shape = f => readFileSync(f, 'utf8').split(/\r?\n/).map(l => /^(#+ |- |\d+\. |\||```|<img |\*\*)/.exec(l)?.[0]).filter(Boolean);
  for (const [zh, en] of [['README.md', 'README.en.md'], ['docs/自己架設.md', 'docs/self-hosting.md']]) expect([en, shape(en)]).toEqual([en, shape(zh)]);
});
