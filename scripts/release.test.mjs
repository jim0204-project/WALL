import { expect, it } from 'vitest';
import { bump, leaks, notesOf } from './release.mjs';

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
