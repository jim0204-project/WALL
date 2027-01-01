import { describe, expect, it } from 'vitest';
import { defaultSettings, emptyPlan, type Plan, type Pt } from './types';
import {
  addWall, angleBetween, deleteWall, detachEnd, dist, moveNodes, planarize, setAngle, straightRun, stretchWall, wallsAt,
} from './geometry';
import { computeShape, wallLength } from './shape';
import { along, placeOpening } from './openings';
import { addTraced, traceWalls, type Seg } from './trace';
import { snapOffset, snapPoint } from './snap';
import { againstWall, CATALOG, furniturePolygon, itemOf, KINDS, newFurniture, partPolygon, partsOf, resizeFurniture, snapFurniture } from './furniture';
import { editLen, fmtArea, fmtLen, parseLen } from './units';

const draw = (...segs: [number, number, number, number][]) =>
  segs.reduce<Plan>((p, [a, b, c, d]) => addWall(p, { x: a, y: b }, { x: c, y: d }, 150, 3000), emptyPlan());
const room = (w = 4000, h = 3000) => draw([0, 0, w, 0], [w, 0, w, h], [w, h, 0, h], [0, h, 0, 0]);
const nodeAt = (p: Plan, x: number, y: number) => p.nodes.find(n => dist(n, { x, y }) < 1)!;
const wallOf = (p: Plan, a: Pt, b: Pt) => {
  const i = nodeAt(p, a.x, a.y).id, j = nodeAt(p, b.x, b.y).id;
  return p.walls.find(w => (w.a === i && w.b === j) || (w.a === j && w.b === i))!;
};
const opts = { tol: 100, settings: defaultSettings };

describe('黏合與分割', () => {
  it('端點相接時黏合', () => {
    const p = room();
    expect([p.nodes.length, p.walls.length]).toEqual([4, 4]);
  });
  it('端點落在牆身時分割成 T 字', () => {
    const p = draw([0, 0, 4000, 0], [2000, 0, 2000, 3000]);
    expect([p.nodes.length, p.walls.length]).toEqual([4, 3]);
    expect(wallsAt(p, nodeAt(p, 2000, 0).id)).toHaveLength(3);
  });
  it('交叉時兩道都分割', () => {
    const p = draw([0, 0, 4000, 4000], [0, 4000, 4000, 0]);
    expect([p.nodes.length, p.walls.length]).toEqual([5, 4]);
  });
  it('一道牆穿過多道牆', () => {
    const p = draw([1000, -500, 1000, 500], [2000, -500, 2000, 500], [0, 0, 3000, 0]);
    expect(p.walls).toHaveLength(7);
  });
  it('重疊的牆合併', () => {
    const p = draw([0, 0, 3000, 0], [2000, 0, 5000, 0]);
    expect(p.walls).toHaveLength(3);
    expect(p.walls.reduce((s, w) => s + dist(p.nodes.find(n => n.id === w.a)!, p.nodes.find(n => n.id === w.b)!), 0)).toBeCloseTo(5000);
  });
  it('拖動端點到牆身後分割，拖到端點後黏合', () => {
    let p = draw([0, 0, 4000, 0], [2000, 1000, 2000, 3000]);
    p = planarize(moveNodes(p, new Map([[nodeAt(p, 2000, 1000).id, { x: 2000, y: 0 }]])));
    expect(p.walls).toHaveLength(3);
    p = planarize(moveNodes(p, new Map([[nodeAt(p, 2000, 3000).id, { x: 4000, y: 0 }]])));
    expect(p.walls).toHaveLength(2);
  });
  it('刪掉隔間後外牆接回一道', () => {
    const p = draw([0, 0, 4000, 0], [2000, 0, 2000, 3000]);
    expect(deleteWall(p, wallOf(p, { x: 2000, y: 0 }, { x: 2000, y: 3000 }).id).walls).toHaveLength(1);
  });
  it('拆開端點', () => {
    const p = room(), n = nodeAt(p, 0, 0);
    const r = detachEnd(p, wallOf(p, { x: 0, y: 0 }, { x: 4000, y: 0 }).id, n.id);
    expect(r.plan.nodes).toHaveLength(5);
    expect(wallsAt(r.plan, n.id)).toHaveLength(1);
  });
  it('斜牆多次分割後不會無限增生', () => {
    let p = draw([0, 0, 7000, 3333]);
    for (let i = 1; i < 12; i++) p = addWall(p, { x: i * 531, y: -1000 }, { x: i * 517, y: 5000 }, 120, 3000);
    expect(planarize(p).walls.length).toBe(p.walls.length);
    expect(p.walls.length).toBe(1 + 11 * 3);
  });
});

describe('尺寸與面積', () => {
  it('矩形房間的淨面積、中心面積與三種牆長', () => {
    const p = room(), s = computeShape(p);
    expect(s.rooms).toHaveLength(1);
    expect(s.rooms[0].net).toBeCloseTo(3850 * 2850, 0);
    expect(s.rooms[0].center).toBeCloseTo(12e6, 0);
    const top = s.walls.find(w => w.wall.id === wallOf(p, { x: 0, y: 0 }, { x: 4000, y: 0 }).id)!;
    expect(['net', 'center', 'outer'].map(b => Math.round(wallLength(top, b as 'net')))).toEqual([3850, 4000, 4150]);
  });
  it('隔間後變兩個房間', () => {
    const p = addWall(room(), { x: 2000, y: 0 }, { x: 2000, y: 3000 }, 100, 3000);
    const r = computeShape(p).rooms;
    expect(r).toHaveLength(2);
    expect(r[0].net).toBeCloseTo((2000 - 75 - 50) * 2850, 0);
  });
  it('房內短牆會從淨面積扣除：相接與獨立兩種', () => {
    const joined = addWall(room(), { x: 2000, y: 0 }, { x: 2000, y: 1000 }, 100, 3000);
    expect(computeShape(joined).rooms[0].net).toBeCloseTo(3850 * 2850 - 100 * 925, 0);
    const island = addWall(room(), { x: 1000, y: 1000 }, { x: 2000, y: 1000 }, 100, 3000);
    expect(computeShape(island).rooms[0].net).toBeCloseTo(3850 * 2850 - 100 * 1000, 0);
  });
  it('改牆長時矩形維持矩形', () => {
    const p = room(), w = wallOf(p, { x: 0, y: 0 }, { x: 4000, y: 0 });
    const q = stretchWall(p, w.id, nodeAt(p, 0, 0).id, 1000);
    expect(nodeAt(q, 5000, 0) && nodeAt(q, 5000, 3000)).toBeTruthy();
    expect(computeShape(q).rooms[0].center).toBeCloseTo(15e6, 0);
  });
  it('拖動外牆時，被隔間切開的整條一起動', () => {
    const p = addWall(room(), { x: 2000, y: 0 }, { x: 2000, y: 3000 }, 100, 3000);
    expect(straightRun(p, wallOf(p, { x: 0, y: 0 }, { x: 2000, y: 0 }).id).size).toBe(3);
  });
  it('設定夾角', () => {
    const p = draw([0, 0, 3000, 0], [0, 0, 0, 2000]);
    const [u, v] = p.walls, n = nodeAt(p, 0, 0).id;
    const q = setAngle(p, n, u.id, v.id, 120);
    expect(angleBetween(q, n, u.id, v.id)).toBeCloseTo(120, 2);
    expect(dist(nodeAt(q, 3000, 0), { x: 3000, y: 0 })).toBe(0);
    const far = q.nodes.find(m => m.id !== n && m.x < 0)!;
    expect(dist(far, { x: 0, y: 0 })).toBeCloseTo(2000, 1);
  });
  it('單位換算', () => {
    const s = { ...defaultSettings };
    expect(fmtLen(3850, s)).toBe('385.0');
    expect(fmtLen(10000, { ...s, lengthUnit: 'chi', lengthDecimals: 2 })).toBe('33.00');
    expect(fmtArea(400e6 / 121, s)).toEqual(['3.31 m²', '1.00 坪']);
    expect(parseLen('12.5', 'cm')).toBe(125);
    expect(parseLen('-3', 'cm')).toBeNull();
    expect(parseLen('abc', 'cm')).toBeNull();
    expect(parseLen(editLen(3850, 'chi'), 'chi')).toBeCloseTo(3850, 0);
  });
});

describe('吸附', () => {
  const p = draw([0, 0, 4000, 0]);
  it('端點優先於牆身', () => expect(snapPoint(p, { x: 3950, y: 40 }, opts)).toMatchObject({ x: 4000, y: 0, kind: 'node' }));
  it('牆身', () => expect(snapPoint(p, { x: 1777, y: 60 }, opts)).toMatchObject({ x: 1800, y: 0, kind: 'wall' }));
  it('角度與格線長度', () => {
    const s = snapPoint(p, { x: 7020, y: 5040 }, { ...opts, from: { x: 7000, y: 3000 } });
    expect([s.x, s.y]).toEqual([7000, 5000]);
  });
  it('從斜角拉回時對齊既有端點', () => {
    const s = snapPoint(p, { x: 60, y: 3030 }, { ...opts, from: { x: 4000, y: 3000 } });
    expect(s.kind).toBe('align');
    expect(s.x).toBeCloseTo(0);
    expect(s.y).toBeCloseTo(3000);
  });
  it('垂直接到牆身', () => {
    const s = snapPoint(p, { x: 2030, y: 40 }, { ...opts, from: { x: 2000, y: 3000 } });
    expect(s.kind).toBe('wall');
    expect(s.x).toBeCloseTo(2000);
  });
  it('平移牆時對齊其他節點', () => {
    const q = room();
    const top = new Set([nodeAt(q, 0, 0).id, nodeAt(q, 4000, 0).id]);
    expect(snapOffset(q, top, { x: 0, y: 1 }, 2960, 100, 100)).toBe(3000);
    expect(snapOffset(q, top, { x: 0, y: 1 }, 1234, 100, 100)).toBe(1200);
  });
});

describe('門窗', () => {
  const door = (p: Plan, wall: string, t: number): Plan => ({ ...p, openings: [{ id: 'd', wall, t, kind: 'door', width: 900, height: 2100, sill: 0, flip: 0 }] });
  const at = (p: Plan) => { const o = placeOpening(p, p.openings[0])!; return along(o, (o.s1 + o.s2) / 2); };
  it('牆被分割時留在原位，刪掉隔間接回後也在原位', () => {
    const p = draw([0, 0, 4000, 0]), d = door(p, p.walls[0].id, 0.75);
    const q = addWall(d, { x: 1500, y: 0 }, { x: 1500, y: 2000 }, 100, 3000);
    expect(at(q).x).toBeCloseTo(3000);
    const r = deleteWall(q, wallOf(q, { x: 1500, y: 0 }, { x: 1500, y: 2000 }).id);
    expect([r.walls.length, Math.round(at(r).x)]).toEqual([1, 3000]);
  });
  it('刪牆時一併刪除', () => {
    const p = draw([0, 0, 4000, 0]);
    expect(deleteWall(door(p, p.walls[0].id, 0.5), p.walls[0].id).openings).toHaveLength(0);
  });
});

describe('底圖轉牆', () => {
  const rect = (x0: number, y0: number, x1: number, y1: number): Seg[] => {
    const c = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    return c.map((p, i) => [p, c[(i + 1) % 4]]);
  };
  it('內外兩圈矩形變成四道相接的牆', () => {
    const p = addTraced(emptyPlan(), traceWalls([...rect(0, 0, 4150, 3150), ...rect(150, 150, 4000, 3000)]), 3000);
    expect([p.walls.length, p.nodes.length, p.walls[0].thickness]).toEqual([4, 4, 150]);
    expect(computeShape(p).rooms[0].net).toBeCloseTo(3850 * 2850, -2);
  });
  it('T 字隔間接到外牆', () => {
    const p = addTraced(emptyPlan(), traceWalls([
      [{ x: 0, y: 0 }, { x: 5000, y: 0 }], [{ x: 0, y: 200 }, { x: 2000, y: 200 }], [{ x: 2100, y: 200 }, { x: 5000, y: 200 }],
      [{ x: 2000, y: 200 }, { x: 2000, y: 3000 }], [{ x: 2100, y: 200 }, { x: 2100, y: 3000 }],
    ]), 3000);
    expect([p.walls.length, p.nodes.length]).toEqual([3, 4]);
  });
});

describe('傢俱', () => {
  it('每一種的零件都在外框內，放大縮小也是', () => {
    for (const kind of KINDS) for (const [k, m] of [[0.5, 0.5], [1, 1], [1.6, 1.6], [0.6, 1.5], [1.5, 0.6]]) {
      if (k !== m && itemOf(kind)!.circle) continue;
      const f = newFurniture(kind, { x: 0, y: 0 });
      Object.assign(f, { w: f.w * k, d: f.d * m });
      const parts = partsOf(f), slack = itemOf(kind)!.stair ? 5 : 0.01; // 弧形扶手的頭尾會斜出一點點
      expect(parts.length, kind).toBeGreaterThan(1);
      for (const p of parts) for (const q of partPolygon(f, p)) {
        expect(Math.abs(q.x), kind).toBeLessThanOrEqual(f.w / 2 + slack);
        expect(Math.abs(q.y), kind).toBeLessThanOrEqual(f.d / 2 + slack);
      }
    }
  });
  it('沙發總寬含扶手，改寬度時扶手厚度不變', () => {
    const xs = (w: number) => {
      const ps = partsOf({ kind: 'sofa3', w, d: 900, h: 850 });
      const left = Math.min(...ps.map(p => p.x - p.w / 2)), right = Math.max(...ps.map(p => p.x + p.w / 2));
      return [right - left, ps.find(p => Math.abs(p.x - p.w / 2 - left) < 0.01)!.w];
    };
    expect(xs(2100)).toEqual([2100, 160]);
    expect(xs(2400)).toEqual([2400, 160]);
  });
  it('拖到牆邊會貼齊牆面，兩件相鄰會對齊', () => {
    const p = room(), walls = computeShape(p).walls;
    const f = { ...newFurniture('sofa2', { x: 940, y: 560 }) }; // 左牆面 x=75、上牆面 y=75
    expect(snapFurniture(p, walls, f, 100)).toEqual({ x: 875, y: 515 });
    expect(snapFurniture(p, walls, { ...f, x: 2000, y: 1500 }, 100)).toEqual({ x: 2000, y: 1500 });
    const q = { ...p, furniture: [{ ...f, x: 875, y: 515 }] };
    const n = snapFurniture(q, walls, { ...newFurniture('coffee', { x: 2260, y: 400 }) }, 100);
    expect(n).toEqual({ x: 2225, y: 375 });
  });
  it('改尺寸時貼牆的一側不動', () => {
    const walls = computeShape(room()).walls, f = { ...newFurniture('sofa2', { x: 875, y: 515 }) };
    expect(resizeFurniture(walls, f, { w: 2000 })).toMatchObject({ w: 2000, x: 1075, y: 515 });
    expect(resizeFurniture(walls, f, { d: 1000 })).toMatchObject({ d: 1000, x: 875, y: 575 });
    expect(resizeFurniture(walls, { ...f, x: 2000, y: 1500 }, { w: 2000 })).toMatchObject({ x: 2000, y: 1500 });
  });
  it('背靠牆：轉向並貼住最近的牆，斜牆也可以', () => {
    const f = againstWall(computeShape(room()).walls, newFurniture('bed2', { x: 3000, y: 1500 }))!;
    expect([f.rot, Math.round(f.x), Math.round(f.y)]).toEqual([90, 3925 - CATALOG.bed2.d / 2, 1500]);
    const g = againstWall(computeShape(draw([0, 0, 3000, 3000])).walls, newFurniture('desk', { x: 2000, y: 1000 }))!;
    expect(g.rot).toBeCloseTo(225);
    const c = furniturePolygon(g), off = (q: Pt) => Math.abs(q.x - q.y) / Math.SQRT2;
    expect(off(c[0])).toBeCloseTo(75);
    expect(off(c[1])).toBeCloseTo(75);
  });
});
