import { expect, it } from 'vitest';
import { newer, parseRelease } from './version';

it('依數字比較版本', () => {
  expect(newer('1.0.10', '1.0.9')).toBe(true);
  expect(newer('1.10.0', '1.9.9')).toBe(true);
  expect(newer('1.0.0', '1.0.0')).toBe(false);
  expect(newer('1.0.0', '2.0.0')).toBe(false);
});
it('不合格的版本資料一律忽略', () => {
  for (const v of [null, {}, { version: 'x' }, { version: '1.0' }, '<html>']) expect(parseRelease(v)).toBeNull();
  expect(parseRelease({ version: '1.2.3', notes: ['a', 3] })).toEqual({ version: '1.2.3', date: '', notes: ['a'], en: [] });
});
