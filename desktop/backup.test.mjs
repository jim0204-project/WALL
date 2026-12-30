import { expect, it } from 'vitest';
import { filesOf, isDue } from './backup.mjs';
const t = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime(); // 2026-12-27 是週日
it('每小時', () => { expect(isDue({ every: 'hour' }, t(30, 9), t(30, 9, 59))).toBe(false); expect(isDue({ every: 'hour' }, t(30, 9), t(30, 10))).toBe(true); });
it('每天：未到時間不做，到了才做，關機錯過會補', () => {
  const c = { every: 'day', time: '20:00' };
  expect(isDue(c, t(29, 20, 1), t(30, 19))).toBe(false);
  expect(isDue(c, t(29, 20, 1), t(30, 20))).toBe(true);
  expect(isDue(c, t(28, 20, 1), t(30, 8))).toBe(true);
});
it('每週日', () => { const c = { every: 'week', time: '20:00' }; expect(isDue(c, t(27, 20, 1), t(30, 21))).toBe(false); expect(isDue(c, t(26, 9), t(30, 21))).toBe(true); });
it('檔名去除不合法字元', () => expect(filesOf([{ id: 'abcdefgh', name: 'A/B:樓', data: '{}' }])[0].name).toBe('A_B_樓-cdefgh.wall'));
