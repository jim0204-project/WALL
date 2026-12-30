import { describe, expect, it } from 'vitest';
import { emptyPlan, type Plan } from './types';
import { addWall, dist } from './geometry';
import { computeShape } from './shape';
import { newFurniture } from './furniture';
import { duplicate, handlesOf, removeItem, resizeItem, rotateItem, snapTurn } from './handles';
import { placeOpening } from './openings';

const base = (): Plan => {
  let p = emptyPlan();
  for (const [a, b, c, d] of [[0, 0, 5000, 0], [5000, 0, 5000, 4000], [5000, 4000, 0, 4000], [0, 4000, 0, 0]]) p = addWall(p, { x: a, y: b }, { x: c, y: d }, 150, 3000);
  return {
    ...p,
    columns: [{ id: 'c', x: 2000, y: 2000, shape: 'rect', w: 600, d: 600, rot: 0, height: 3000 }, { id: 'r', x: 1000, y: 3000, shape: 'round', w: 500, d: 500, rot: 0, height: 3000 }],
    beams: [{ id: 'b', p1: { x: 1000, y: 1000 }, p2: { x: 3000, y: 1000 }, width: 400, depth: 700, bottom: 2300 }],
    dims: [{ id: 'd', p1: { x: 0, y: 5000 }, p2: { x: 1000, y: 5000 } }],
    furniture: [{ ...newFurniture('sofa3', { x: 1125, y: 525 }), id: 'f' }],
    openings: [{ id: 'o', wall: p.walls[0].id, t: 0.5, kind: 'door', width: 900, height: 2100, sill: 0, flip: 0 }],
  };
};
const ref = (type: string, id: string) => ({ type, id });
const all = [ref('column', 'c'), ref('column', 'r'), ref('beam', 'b'), ref('dim', 'd'), ref('furniture', 'f'), ref('opening', 'o')];

describe('四角功能鈕', () => {
  it('鈕之間保持可點的距離，圓形沒有旋轉', () => {
    const p = base();
    for (const r of all) for (const s of [0.01, 0.07, 0.5]) {
      const hs = handlesOf(p, r, s);
      expect(hs.length).toBeGreaterThanOrEqual(3);
      for (const a of hs) for (const b of hs) if (a !== b) expect(dist(a.at, b.at) * s).toBeGreaterThanOrEqual(63.9);
    }
    expect(handlesOf(p, ref('column', 'r'), 0.07).map(h => h.kind)).toEqual(['delete', 'copy', 'resize']);
    expect(handlesOf(p, ref('wall', p.walls[0].id), 0.07)).toEqual([]);
  });
  it('複製不動原件，刪除還原成原本數量', () => {
    const p = base();
    for (const r of all) {
      const q = duplicate(p, r, true)!;
      expect(dist(handlesOf(q.plan, r, 0.07)[0].at, handlesOf(p, r, 0.07)[0].at)).toBe(0);
      expect(dist(handlesOf(q.plan, { ...r, id: q.id }, 0.07)[0].at, handlesOf(p, r, 0.07)[0].at)).toBeGreaterThan(100);
      expect(removeItem(q.plan, { ...r, id: q.id })).toEqual(p);
    }
  });
  it('門窗複製到牆上空位，放不下就不複製', () => {
    let p = base(), n = 0;
    for (let q; (q = duplicate(p, ref('opening', 'o'), true)); n++) p = q.plan;
    expect(n).toBe(4);
    const s = p.openings.map(o => placeOpening(p, o)!).sort((a, b) => a.s1 - b.s1);
    for (let i = 1; i < s.length; i++) expect(s[i].s1).toBeGreaterThanOrEqual(s[i - 1].s2 - 0.01);
  });
  it('縮放：對角固定，靠近牆面貼齊', () => {
    const p = base(), walls = computeShape(p).walls;
    expect(resizeItem(p, walls, ref('column', 'c'), { x: 203, y: 0 }, 50).columns[0]).toMatchObject({ x: 2100, y: 2000, w: 800, d: 600 });
    expect(resizeItem(p, walls, ref('column', 'r'), { x: 100, y: 20 }, 50).columns[1]).toMatchObject({ x: 1000, y: 3000, w: 700, d: 700 });
    const f = resizeItem(p, walls, ref('furniture', 'f'), { x: 2720, y: 0 }, 100).furniture[0];
    expect([f.x - f.w / 2, f.x + f.w / 2, f.d]).toEqual([75, 4925, 900]);
    expect(resizeItem(p, walls, ref('beam', 'b'), { x: 500, y: 50 }, 50).beams[0]).toMatchObject({ p1: { x: 1000, y: 1000 }, p2: { x: 3500, y: 1000 }, width: 500 });
    const o = resizeItem(p, walls, ref('opening', 'o'), { x: 9999, y: 0 }, 50);
    expect(placeOpening(o, o.openings[0])).toMatchObject({ s1: 2050, s2: 5000 });
  });
  it('轉過角度的物件縮放時，對角仍固定', () => {
    const p = rotateItem(base(), ref('column', 'c'), 90), q = resizeItem(p, [], ref('column', 'c'), { x: 0, y: 200 }, 50).columns[0];
    expect([q.w, q.d, Math.round(q.x), Math.round(q.y)]).toEqual([800, 600, 2000, 2100]);
  });
  it('旋轉吸附到 15 度或牆的方向', () => {
    const p = base();
    expect(snapTurn(p, ref('column', 'c'), 43, 15)).toBeCloseTo(45);
    expect(snapTurn(p, ref('column', 'c'), 38.4, 15)).toBeCloseTo(38);
    const q = addWall(p, { x: 8000, y: 0 }, { x: 9000, y: Math.tan(37 * Math.PI / 180) * 1000 }, 150, 3000);
    expect(snapTurn(q, ref('column', 'c'), 39, 0)).toBeCloseTo(37, 1);
    const b = rotateItem(p, ref('beam', 'b'), 90).beams[0];
    expect([b.p1.x, b.p1.y, b.p2.x, b.p2.y].map(Math.round)).toEqual([2000, 0, 2000, 2000]);
  });
});
