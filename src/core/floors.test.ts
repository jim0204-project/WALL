import { describe, expect, it } from 'vitest';
import { addFloor, floorAt, floorsOf, goFloor, levelOf, removeFloor, storey, toBase, guideOf } from './floors';
import { addWall, deleteWall, moveNodes } from './geometry';
import { newFurniture } from './furniture';
import { punch } from './punch';
import { emptyPlan, type Plan, type Pt } from './types';

const wall = (p: Plan, x: number, h = 3000) => addWall(p, { x: 0, y: x }, { x: 4000, y: x }, 150, h);
const levels = (p: Plan) => floorsOf(p).map(f => f.level);

describe('樓層', () => {
  const one = { ...wall(emptyPlan(), 0), north: 30, furniture: [newFurniture('sofa3', { x: 0, y: 0 })] };
  it('加一層時沿用牆，不帶傢俱；空白的什麼都沒有', () => {
    const two = addFloor(one, 1, true);
    expect([levelOf(two), two.walls.length, two.furniture.length, two.north]).toEqual([1, 1, 0, 30]);
    expect(addFloor(one, 1, false).walls).toEqual([]);
    expect(levels(addFloor(addFloor(two, 1, false), -1, false))).toEqual([-1, 0, 1, 2]);
  });
  it('切換來回不改變內容，存檔時固定 1 樓在最外層', () => {
    const two = wall(addFloor(one, 1, true), 2000), base = toBase(two);
    expect(base.level).toBeUndefined();
    expect([base.walls.length, base.furniture.length, base.floors!.length]).toEqual([1, 1, 1]);
    expect(base.floors![0].plan).not.toHaveProperty('floors');
    expect(toBase(goFloor(base, 1))).toEqual(base);
    expect(goFloor(base, 5)).toBe(base);
    expect(toBase(one)).toBe(one);
  });
  it('在一層裡畫牆、刪牆、移動，其他樓層都還在', () => {
    let p = addFloor(one, 1, true);
    p = wall(p, 1500); p = moveNodes(p, new Map([[p.nodes[0].id, { x: 10, y: 10 }]])); p = deleteWall(p, p.walls[0].id);
    expect([levelOf(p), levels(p).length, floorAt(p, 0)!.furniture.length]).toEqual([1, 2, 1]);
  });
  it('刪除後往 1 樓靠攏', () => {
    let p = addFloor(addFloor(addFloor(one, 1, false), 1, false), -1, false); // B1、1、2、3
    p = { ...goFloor(p, 2), floorName: '頂樓' };
    const q = removeFloor(p, 1);
    expect([levels(q), levelOf(q), q.floorName]).toEqual([[-1, 0, 1], 1, '頂樓']);
    expect(levels(removeFloor(p, 0))).toEqual([-1, 0, 1]);
    expect(levels(removeFloor(p, -1))).toEqual([0, 1, 2]);
    const down = addFloor(one, -1, false), only = removeFloor(down, 0);
    expect([levels(only), only.floors, only.level]).toEqual([[0], undefined, undefined]);
    expect(removeFloor(one, 0)).toBe(one);
  });
  it('參考的牆：樓上看樓下、地下室看樓上，1 樓不看樓上', () => {
    const up = addFloor(one, 1, true), down = addFloor(goFloor(up, 0), -1, false);
    expect([guideOf(up), guideOf(goFloor(up, 0)), guideOf(down)].map(g => g && levelOf(g))).toEqual([0, undefined, 0]);
  });
  it('樓高取最高的牆', () => { expect([storey(wall(one, 900, 3300)), storey(emptyPlan(), 2800)]).toEqual([3300, 2800]); });
});

describe('樓板開口', () => {
  const area = (ps: Pt[]) => Math.abs(ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);
  const sum = (all: Pt[][]) => all.reduce((s, p) => s + area(p), 0), box = (a: number, b: number, c: number, d: number): Pt[] => [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }];
  const room: Pt[] = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 3000 }, { x: 3000, y: 3000 }, { x: 3000, y: 5000 }, { x: 0, y: 5000 }];
  it('沒有樓梯就原樣', () => { expect(punch(room, [box(9000, 0, 9900, 900)])).toEqual([room]); });
  it('挖掉的面積剛好是重疊的部分，貼牆、出界、相鄰的開口都一樣', () => {
    for (const r of [room, [...room].reverse()]) {
      expect(sum(punch(r, [box(1000, 1000, 2000, 2000)]))).toBeCloseTo(24e6 - 1e6, 0);
      expect(sum(punch(r, [box(0, 0, 900, 260), box(0, 260, 900, 520)].map(h => [...h].reverse())))).toBeCloseTo(24e6 - 900 * 520, 0);
      expect(sum(punch(r, [box(-500, 4000, 900, 6000)]))).toBeCloseTo(24e6 - 9e5, 0);
      expect(sum(punch(r, [box(2500, 2500, 4000, 4000)]))).toBeCloseTo(24e6 - (500 * 1500 + 1000 * 500), 0);
    }
  });
});
