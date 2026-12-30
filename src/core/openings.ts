import type { Opening, Plan, Pt, Wall } from './types';
import { dist, nodeMap, project, sub, unit } from './geometry';

export interface Placed { o: Opening; wall: Wall; a: Pt; dir: Pt; len: number; s1: number; s2: number }

/** 算出門窗在牆上的位置；t 是中心點沿牆 a→b 的比例，超出牆端時往內推 */
export function placeOpening(plan: Plan, o: Opening): Placed | null {
  const wall = plan.walls.find(w => w.id === o.wall);
  if (!wall) return null;
  const pos = nodeMap(plan), a = pos.get(wall.a)!, b = pos.get(wall.b)!, len = dist(a, b);
  const half = Math.min(o.width, len) / 2, s = Math.min(len - half, Math.max(half, o.t * len));
  return { o, wall, a, dir: unit(sub(b, a)), len, s1: s - half, s2: s + half };
}
export const along = (p: Placed, s: number, side = 0): Pt => ({
  x: p.a.x + p.dir.x * s - p.dir.y * side, y: p.a.y + p.dir.y * s + p.dir.x * side,
});

/** 找最近的牆，回傳門窗要放的位置 */
export function wallUnder(plan: Plan, p: Pt, tol: number): { wall: Wall; t: number } | null {
  const pos = nodeMap(plan);
  let best: { wall: Wall; t: number; d: number } | null = null;
  for (const wall of plan.walls) {
    const r = project(p, pos.get(wall.a)!, pos.get(wall.b)!), d = r.d - wall.thickness / 2;
    if (d <= tol && (!best || d < best.d)) best = { wall, t: r.t, d };
  }
  return best;
}
