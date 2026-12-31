import { describe, expect, it } from 'vitest';
import { drawWall, lengthOf, newRun, type Drawn } from './draw';
import { addWall, dist } from './geometry';
import { computeShape } from './shape';
import type { Snap } from './snap';
import { emptyPlan, type LengthBasis, type Plan, type Pt } from './types';

const opt = (basis: LengthBasis = 'net') => ({ thickness: 150, height: 2800, basis });
const at = (x: number, y: number, kind: Snap['kind'] = 'free'): Snap => ({ x, y, kind, guides: [] });
/** 從上一道的終點往 deg 方向畫；向右 0°、逆時針 */
const typed = (d: { plan: Plan; p2: Pt; run: Drawn['run'] }, deg: number, len: number, basis: LengthBasis = 'net') => {
  const r = deg * Math.PI / 180, p = d.p2;
  return drawWall(d.plan, p, at(p.x + Math.cos(r) * 1000, p.y - Math.sin(r) * 1000), len, opt(basis), d.run)!;
};
const start = (plan = emptyPlan(), p2: Pt = { x: 0, y: 0 }) => ({ plan, p2, run: newRun() });
const lens = (p: Plan, basis: LengthBasis = 'net') => p.walls.map(w => Math.round(lengthOf(p, w.id, basis) * 10) / 10);

describe('輸入的長度等於標註的長度', () => {
  it('接上轉角後，前一道仍是輸入的數字', () => {
    const d = typed(typed(start(), 0, 3600), 270, 3000);
    expect(lens(d.plan)).toEqual([3600, 3000]);
    expect(d.len).toBeCloseTo(3000, 1);
    expect(d.p2.x).toBeCloseTo(3675, 1);
  });
  it('四道都輸入：自動封閉，淨面積剛好', () => {
    const d = typed(typed(typed(typed(start(), 0, 3600), 270, 3000), 180, 3600), 90, 3000);
    expect(d.joined).toBe(true);
    expect(d.plan.nodes).toHaveLength(4);
    expect(lens(d.plan)).toEqual([3600, 3000, 3600, 3000]);
    expect(computeShape(d.plan).rooms[0].net / 1e6).toBeCloseTo(10.8, 3);
  });
  it('前三道輸入，最後點回起點', () => {
    const c = typed(typed(typed(start(), 0, 3600), 270, 3000), 180, 3600);
    const o = c.plan.nodes[0], d = drawWall(c.plan, c.p2, at(o.x, o.y, 'node'), null, opt(), c.run)!;
    expect(lens(d.plan)).toEqual([3600, 3000, 3600, 3000]);
  });
  it('L 形房間與斜牆', () => {
    let d = typed(start(), 0, 5000);
    for (const [a, l] of [[270, 2000], [180, 2000], [270, 1500], [180, 2850]]) d = typed(d, a, l);
    expect(lens(d.plan).slice(0, 5)).toEqual([5000, 2000, 2000, 1500, 2850]);
    expect(lens(typed(typed(start(), 0, 3600), 300, 2505).plan)).toEqual([3600, 2505]);
  });
  it('牆心與外緣基準也一樣', () => {
    for (const b of ['center', 'outer'] as const) expect(lens(typed(typed(typed(start(), 0, 3600, b), 270, 3000, b), 180, 3600, b).plan, b)).toEqual([3600, 3000, 3600]);
  });
  it('隔間牆：長度剛好到對面牆時接上', () => {
    let p = emptyPlan();
    for (const [a, b] of [[[0, 0], [4000, 0]], [[4000, 0], [4000, 3000]], [[4000, 3000], [0, 3000]], [[0, 3000], [0, 0]]]) p = addWall(p, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }, 150, 2800);
    const d = typed(start(p, { x: 1500, y: 0 }), 270, 2850);
    expect(d.joined).toBe(true);
    expect(d.p2.y).toBeCloseTo(3000, 1);
    const s = typed(start(p, { x: 1500, y: 0 }), 270, 1000);
    expect(s.joined).toBe(false);
    expect(s.len).toBeCloseTo(1000, 1);
  });
});
describe('不動到其他牆', () => {
  const house = addWall(emptyPlan(), { x: 0, y: 0 }, { x: 8000, y: 0 }, 150, 2800);
  it('從既有的牆拉出一間房，既有的牆不移動', () => {
    const b = typed(typed(start(house, { x: 1000, y: 0 }), 270, 3000), 0, 3600);
    const d = drawWall(b.plan, b.p2, at(b.p2.x, 0, 'wall'), null, opt(), b.run)!;
    expect(d.plan.nodes.filter(n => n.x === 0 || n.x === 8000).map(n => n.y)).toEqual([0, 0]);
    expect(d.p2.y).toBeCloseTo(0, 3);
    expect(d.p1.x).toBeCloseTo(d.p2.x, 3);
    const w = d.plan.walls.find(k => Math.abs(lengthOf(d.plan, k.id, 'net') - 3600) < 0.1);
    expect(w).toBeTruthy();
  });
  it('只用滑鼠畫的牆照舊', () => {
    const a = drawWall(emptyPlan(), { x: 0, y: 0 }, at(3000, 0), null, opt(), newRun())!;
    const b = drawWall(a.plan, a.p2, at(3000, 2000), null, opt(), a.run)!;
    expect(b.plan.nodes.map(n => [n.x, n.y])).toEqual([[0, 0], [3000, 0], [3000, 2000]]);
  });
  it('輸入後又改過長度，就不再拉回原本的數字', () => {
    const a = typed(start(), 0, 3600), plan = { ...a.plan, nodes: a.plan.nodes.map(n => (n.x ? { ...n, x: 5000 } : n)) };
    const b = typed({ ...a, plan, p2: { x: 5000, y: 0 } }, 270, 2000);
    expect(b.plan.nodes.some(n => dist(n, { x: 5000, y: 0 }) < 0.01)).toBe(true);
  });
});
