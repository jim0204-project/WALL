import { describe, expect, it } from 'vitest';
import { itemOf, KINDS, newFurniture, onFurniture, openingsOf, partsOf, stairsOf } from './furniture';
import { flightOf, minSteps } from './stairs';
import { inside } from './shape';
import { dist } from './geometry';

const kinds = KINDS.filter(k => itemOf(k)!.stair);
const mid = (ps: { x: number; y: number }[]) => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length });

describe('樓梯', () => {
  it('踏板比階數少一片，照順序相連，走的路線都在踏板上', () => {
    for (const kind of kinds) for (const steps of [undefined, minSteps(itemOf(kind)!.stair!), 24]) {
      const f = { ...newFurniture(kind, { x: 500, y: -300 }), rot: 30, flip: true, steps }, s = stairsOf(f)!;
      expect(s.treads.length, kind).toBe(s.n - 1);
      for (let i = 1; i < s.treads.length; i++) {
        const gap = Math.min(...s.treads[i].flatMap(p => s.treads[i - 1].map(q => dist(p, q))));
        expect(gap, `${kind} ${i}`).toBeLessThan(120);
      }
      for (const p of s.path.slice(1, -1)) expect(s.treads.some(t => inside(p, t) || dist(mid(t), p) < 400), kind).toBe(true);
      expect(openingsOf(f)).toEqual(s.treads);
    }
  });
  it('預設尺寸好走：階高不超過 20 公分，級深至少 21 公分（旋轉梯除外）', () => {
    for (const kind of kinds) {
      const f = newFurniture(kind, { x: 0, y: 0 }), s = flightOf(itemOf(kind)!.stair!, f);
      expect(s.n).toBe(17);
      expect(s.rise, kind).toBeLessThanOrEqual(200);
      if (kind !== 'stairSpiral') expect(s.going, kind).toBeGreaterThanOrEqual(210);
    }
  });
  it('最上面一片踏板比上一層低一階', () => {
    const f = { ...newFurniture('stairU', { x: 0, y: 0 }), h: 3200, steps: 16 };
    const top = Math.max(...partsOf(f).filter(p => p.mat === 'wood').map(p => p.z + p.h));
    expect(top).toBeCloseTo(3000);
  });
  it('轉角樓梯中間空的地方點不到', () => {
    const f = newFurniture('stairL', { x: 0, y: 0 });
    expect(onFurniture(f, { x: -1300, y: 1000 })).toBe(true);
    expect(onFurniture(f, { x: 1000, y: 1000 })).toBe(false);
    expect(onFurniture({ ...f, flip: true }, { x: 1300, y: 1000 })).toBe(true);
  });
});
