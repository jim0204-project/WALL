import { describe, expect, it } from 'vitest';
import { addWall } from './geometry';
import { degOf, lineEnd, parseDeg } from './line';
import type { Snap } from './snap';
import { emptyPlan } from './types';

const O = { x: 0, y: 0 }, at = (x: number, y: number): Snap => ({ x, y, kind: 'free', guides: [] });
const none = emptyPlan();

describe('畫牆時輸入長度與角度', () => {
  it('都沒輸入就用游標的位置', () => expect(lineEnd(none, O, at(5, 6), O, null, null, 100)).toMatchObject({ x: 5, y: 6 }));
  it('只輸入長度：方向跟著游標', () => {
    expect(lineEnd(none, O, at(0, 700), at(3, 700), 3000, null, 100)).toMatchObject({ x: 0, y: 3000 });
    expect(lineEnd(none, O, at(0, 0), O, 3000, null, 100)).toMatchObject({ x: 3000, y: 0 });
  });
  it('只輸入角度：長度跟著游標，取格線間距', () => {
    const e = lineEnd(none, O, at(0, 0), { x: 10, y: -1230 }, null, 90, 100)!;
    expect([Math.round(e.x), Math.round(e.y)]).toEqual([0, -1200]);
  });
  it('兩個都輸入：不需要游標', () => {
    const e = lineEnd(none, O, null, null, 2000, 30, 100)!;
    expect(e.x).toBeCloseTo(1732.05, 1); expect(e.y).toBeCloseTo(-1000, 5);
    expect(lineEnd(none, O, null, null, 2000, null, 100)).toBeNull();
    expect(lineEnd(none, O, null, null, null, 30, 100)).toBeNull();
  });
  it('剛好落在既有端點或牆身時會接上', () => {
    const p = addWall(none, { x: 0, y: 2000 }, { x: 4000, y: 2000 }, 150, 2800);
    expect(lineEnd(p, O, null, null, 2000, 270, 100)).toMatchObject({ kind: 'node' });
    expect(lineEnd(p, { x: 1000, y: 0 }, null, null, 2000, 270, 100)).toMatchObject({ kind: 'wall' });
    expect(lineEnd(p, { x: 1000, y: 0 }, null, null, 1500, 270, 100)).toMatchObject({ kind: 'free' });
  });
});
it('角度向右為 0，逆時針增加', () => {
  expect([at(1, 0), at(0, -1), at(-1, 0), at(0, 1)].map(p => degOf(O, p))).toEqual([0, 90, 180, 270]);
  expect(['45', '-30', '22.5', '.5', '', '.', '-', '1a'].map(parseDeg)).toEqual([45, -30, 22.5, 0.5, null, null, null, null]);
});
