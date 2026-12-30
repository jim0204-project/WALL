import type { Dim, LengthBasis, Plan, Pt } from './types';
import { dist, dot, lerp, sub, unit } from './geometry';
import { inside, type Room, type Shape, type WallShape } from './shape';

/** 一條尺寸線：量 a 到 b，沿法線 v 移開 off。base 是延伸線從多遠開始畫（物件邊緣） */
export interface DimLine { type: 'wall' | 'dim'; id: string; a: Pt; b: Pt; v: Pt; off: number; base: number; len: number; auto: boolean }
/** 尺寸線預設離物件邊緣幾像素 */
export const GAP = 24;
export const shift = (p: Pt, v: Pt, k: number): Pt => ({ x: p.x + v.x * k, y: p.y + v.y * k });
export const normal = (a: Pt, b: Pt): Pt => { const d = unit(sub(b, a)); return { x: -d.y, y: d.x }; };

/** 選沒有房間的那一側（1 為 v 方向）；兩側相同時放上方或左方 */
function openSide(a: Pt, b: Pt, v: Pt, reach: number, rooms: Room[]): 1 | -1 {
  const m = lerp(a, b, 0.5), busy = (k: number) => rooms.some(r => inside(shift(m, v, k * reach), r.points)), p = busy(1), n = busy(-1);
  if (p !== n) return p ? -1 : 1;
  return v.y < -0.01 || (Math.abs(v.y) <= 0.01 && v.x < 0) ? 1 : -1;
}

export function wallDim(w: WallShape, basis: LengthBasis, rooms: Room[], s: number): DimLine {
  const d = unit(sub(w.b, w.a)), v = { x: -d.y, y: d.x }, at = (p: Pt) => dot(sub(p, w.a), d), t = w.wall.thickness / 2;
  const l = [at(w.la), at(w.lb)], r = [at(w.ra), at(w.rb)], long = l[1] - l[0] >= r[1] - r[0];
  // 與 wallLength 相同：淨尺寸取較短的一面，外緣取較長的一面
  const [p, q] = basis === 'center' ? [0, dist(w.a, w.b)] : (basis === 'outer') === long ? l : r;
  const auto = w.wall.dim === undefined;
  return {
    type: 'wall', id: w.wall.id, a: shift(w.a, d, p), b: shift(w.a, d, q), v, base: t, len: Math.max(0, q - p), auto,
    off: auto ? openSide(w.a, w.b, v, t + 100, rooms) * (t + GAP / s) : w.wall.dim!,
  };
}
export const dimLine = (d: Dim): DimLine => ({ type: 'dim', id: d.id, a: d.p1, b: d.p2, v: normal(d.p1, d.p2), base: 0, off: d.off ?? 0, len: dist(d.p1, d.p2), auto: false });
export const linesOf = (plan: Plan, shape: Shape, basis: LengthBasis, s: number, walls: boolean): DimLine[] =>
  [...(walls ? shape.walls.map(w => wallDim(w, basis, shape.rooms, s)) : []), ...plan.dims.map(dimLine)];

/** 新的標註自動拉離被量的線，放在沒有房間的一側；那裡已有平行的尺寸線就再往外一層 */
export function newDimOffset(a: Pt, b: Pt, rooms: Room[], s: number, lines: DimLine[] = []): number {
  const v = normal(a, b), d = unit(sub(b, a)), L = dist(a, b), side = openSide(a, b, v, 200, rooms), gap = 18 / s;
  const taken = lines.filter(l => Math.abs(dot(l.v, v)) > 0.999).flatMap(l => {
    const t = [l.a, l.b].map(p => dot(sub(p, a), d));
    return Math.max(...t) > 1 && Math.min(...t) < L - 1 ? [side * dot(sub(shift(l.a, l.v, l.off), a), v)] : [];
  }).sort((p, q) => p - q);
  let off = GAP / s;
  for (const k of taken) if (Math.abs(k - off) < gap) off = k + gap;
  return side * Math.round(off / 10) * 10;
}

/** 拖動尺寸線：靠近其他平行的尺寸線時排成一直線；拖回物件上就恢復自動位置 */
export function dragDim(plan: Plan, lines: DimLine[], me: DimLine, d: Pt, tol: number): Plan {
  const mid = lerp(me.a, me.b, 0.5);
  let off = me.off + dot(d, me.v), gap = tol * 0.6;
  for (const k of lines) {
    if ((k.type === me.type && k.id === me.id) || Math.abs(dot(k.v, me.v)) < 0.9999) continue;
    const at = dot(sub(shift(k.a, k.v, k.off), mid), me.v), e = Math.abs(at - (me.off + dot(d, me.v)));
    if (Math.sign(at) === Math.sign(off) && Math.abs(at) > me.base && e < gap) { gap = e; off = at; }
  }
  off = Number(off.toFixed(1));
  if (me.type === 'dim') return { ...plan, dims: plan.dims.map(k => (k.id === me.id ? { ...k, off: Math.abs(off) < tol * 0.5 ? 0 : off } : k)) };
  return { ...plan, walls: plan.walls.map(({ dim, ...k }) => (k.id !== me.id ? (dim === undefined ? k : { ...k, dim }) : Math.abs(off) <= me.base ? k : { ...k, dim: off })) };
}
