import { describe, expect, it } from 'vitest';
import { emptyPlan, type Plan } from './types';
import { addWall, dist } from './geometry';
import { computeShape, wallLength } from './shape';
import { dragDim, linesOf, newDimOffset, wallDim } from './dims';

const room = () => [[0, 0, 4000, 0], [4000, 0, 4000, 3000], [4000, 3000, 0, 3000], [0, 3000, 0, 0]].reduce<Plan>((p, [a, b, c, d]) => addWall(p, { x: a, y: b }, { x: c, y: d }, 150, 3000), emptyPlan());

describe('尺寸線', () => {
  it('量到的長度與牆長一致（淨、牆心、外緣）', () => {
    const p = addWall(room(), { x: 0, y: 0 }, { x: -2000, y: -900 }, 200, 3000), s = computeShape(p);
    for (const basis of ['net', 'center', 'outer'] as const) for (const w of s.walls) {
      const l = wallDim(w, basis, s.rooms, 0.07);
      expect(dist(l.a, l.b)).toBeCloseTo(wallLength(w, basis), 3);
      expect(l.len).toBeCloseTo(wallLength(w, basis), 3);
    }
  });
  it('自動放在房間外側', () => {
    const p = room(), s = computeShape(p);
    for (const l of linesOf(p, s, 'net', 0.07, true)) {
      const x = (l.a.x + l.b.x) / 2 + l.v.x * l.off, y = (l.a.y + l.b.y) / 2 + l.v.y * l.off;
      expect(x < -75 || x > 4075 || y < -75 || y > 3075).toBe(true);
    }
  });
  it('拉遠後記住位置，會與平行的尺寸線對齊，拖回牆上就恢復自動', () => {
    let p = room();
    const lines = () => linesOf(p, computeShape(p), 'net', 0.07, true), top = () => lines().find(l => l.id === p.walls[0].id)!;
    p = dragDim(p, lines(), top(), { x: 300, y: -500 }, 100);
    expect(Math.abs(p.walls[0].dim!)).toBeCloseTo(75 + 24 / 0.07 + 500, 0);
    p = { ...p, dims: [{ id: 'd', p1: { x: 0, y: 0 }, p2: { x: 4000, y: 0 }, off: -1500 }] };
    p = dragDim(p, lines(), top(), { x: 0, y: -(1500 - Math.abs(p.walls[0].dim!)) + 30 }, 100);
    expect(Math.abs(p.walls[0].dim!)).toBe(1500);
    p = dragDim(p, lines(), top(), { x: 0, y: 1500 }, 100);
    expect('dim' in p.walls[0]).toBe(false);
  });
  it('新標註放在沒有房間的一側', () => {
    const p = room(), rooms = computeShape(p).rooms;
    expect(newDimOffset({ x: 0, y: -75 }, { x: 4000, y: -75 }, rooms, 0.07)).toBeLessThan(0);
    expect(newDimOffset({ x: 0, y: 3075 }, { x: 4000, y: 3075 }, rooms, 0.07)).toBeGreaterThan(0);
  });
  it('新標註不壓在已有的尺寸線上', () => {
    const p = room(), s = computeShape(p), lines = linesOf(p, s, 'net', 0.07, true);
    const off = newDimOffset({ x: 0, y: 3000 }, { x: 4000, y: 3000 }, s.rooms, 0.07, lines);
    expect(off).toBeGreaterThan(75 + 24 / 0.07 + 17 / 0.07);
  });
});
