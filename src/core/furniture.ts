import type { Furniture, Plan, Pt } from './types';
import { dist, dot, project, sub, uid, unit } from './geometry';
import { inside, polygonOf, type WallShape } from './shape';
import { CATALOG, type Box, type Item, type Look, type Mat } from './catalog';
import { flightOf, makeStair, type Flight } from './stairs';

export { CATALOG, GROUPS, type Mat } from './catalog';
/** 傢俱的一個方塊、橢圓柱或任意形狀的柱體（ps）。平面座標以傢俱中心為原點，背面朝 -y */
export interface Part extends Look { x: number; y: number; w: number; d: number; z: number; h: number; mat: Mat; r: number; round: boolean; ps?: Pt[] }


export type FurnitureKind = keyof typeof CATALOG;
export const KINDS = Object.keys(CATALOG) as FurnitureKind[];
export const itemOf = (kind: string): Item | undefined => (Object.hasOwn(CATALOG, kind) ? (CATALOG as Record<string, Item>)[kind] : undefined);

/** 組成傢俱的零件，由低到高排列（平面圖依序疊上去） */
export function partsOf(f: Pick<Furniture, 'kind' | 'w' | 'd' | 'h' | 'flip' | 'z' | 'steps' | 'run'>): Part[] {
  const it = itemOf(f.kind), out: Part[] = [], side = f.flip ? -1 : 1;
  if (!it) return out;
  const base = f.z ?? it.z ?? 0;
  const box = ((x0, y0, x1, y1, z0, z1, mat, r = 0) => {
    // 尺寸調得很小時，有些細部會放不下，直接略過
    if (x1 - x0 < 1 || y1 - y0 < 1 || z1 - z0 < 1) return;
    out.push({ x: side * (x0 + x1 - f.w) / 2, y: (y0 + y1 - f.d) / 2, w: x1 - x0, d: y1 - y0, z: base + z0, h: z1 - z0, mat, r: r === 'round' ? 0 : Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2), round: r === 'round' });
  }) as Box;
  box.poly = (pts, z0, z1, mat, look) => {
    if (z1 - z0 < 1) return;
    const ps = pts.map(p => ({ x: side * (p.x - f.w / 2), y: p.y - f.d / 2 })), xs = ps.map(p => p.x), ys = ps.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (x1 - x0 < 1 || y1 - y0 < 1) return;
    const tilt = look?.tilt && { x: side * look.tilt.x, y: look.tilt.y };
    out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, d: y1 - y0, z: base + z0, h: z1 - z0, mat, r: 0, round: false, ps, ...(tilt ? { tilt } : {}), ...(look?.hide ? { hide: true } : {}) });
  };
  box.disc = (cx, cy, r, z0, z1, mat) => box(cx - r, cy - r, cx + r, cy + r, z0, z1, mat, 'round');
  if (it.stair) makeStair(box, it.stair, f); else it.make(box, f.w, f.d, f.h);
  return out.sort((a, b) => a.z + a.h - b.z - b.h);
}

const place = (f: Pick<Furniture, 'x' | 'y' | 'rot'>) => {
  const r = f.rot * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  return (x: number, y: number): Pt => ({ x: f.x + x * cos - y * sin, y: f.y + x * sin + y * cos });
};
export function partPolygon(f: Pick<Furniture, 'x' | 'y' | 'rot'>, p: Part): Pt[] {
  const at = place(f);
  if (p.ps) return p.ps.map(q => at(q.x, q.y));
  if (p.round) return Array.from({ length: 28 }, (_, i) => at(p.x + Math.cos(i * Math.PI / 14) * p.w / 2, p.y + Math.sin(i * Math.PI / 14) * p.d / 2));
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  if (!p.r) return corners.map(([i, j]) => at(p.x + i * p.w / 2, p.y + j * p.d / 2));
  const cuts = p.r > 90 ? 8 : 3; // 大圓角切細一點
  return corners.flatMap(([i, j], k) => Array.from({ length: cuts + 1 }, (_, n) => {
    const a = (k + n / cuts) * Math.PI / 2;
    return at(p.x + i * (p.w / 2 - p.r) + Math.cos(a) * p.r, p.y + j * (p.d / 2 - p.r) + Math.sin(a) * p.r);
  }));
}
export function furniturePolygon(f: Furniture): Pt[] {
  const at = place(f);
  return [at(-f.w / 2, -f.d / 2), at(f.w / 2, -f.d / 2), at(f.w / 2, f.d / 2), at(-f.w / 2, f.d / 2)];
}

/** 點在傢俱上；中間空著的（L 型、轉角樓梯）點空的地方不算 */
export const onFurniture = (f: Furniture, p: Pt) => inside(p, furniturePolygon(f)) && (!itemOf(f.kind)?.hollow || partsOf(f).some(k => inside(p, partPolygon(f, k))));

/** 樓梯在平面上的樣子：踏板與上樓的路線，座標為圖面位置 */
export interface Stairs extends Omit<Flight, 'rails'> { f: Furniture }
const stairs = new WeakMap<Furniture, Stairs | null>();
export function stairsOf(f: Furniture): Stairs | null {
  let s = stairs.get(f);
  if (s === undefined) {
    const kind = itemOf(f.kind)?.stair;
    if (kind) {
      const { rails, ...k } = flightOf(kind, f), put = place(f), at = (p: Pt) => put((f.flip ? -1 : 1) * (p.x - f.w / 2), p.y - f.d / 2);
      s = { ...k, f, treads: k.treads.map(t => t.map(at)), path: k.path.map(at) };
    } else s = null;
    stairs.set(f, s);
  }
  return s;
}
/** 上一層樓板要留的開口：每一塊都是凸多邊形 */
export const openingsOf = (f: Furniture): Pt[][] => (!itemOf(f.kind)?.climb ? [] : stairsOf(f)?.treads ?? [furniturePolygon(f)]);

export const newFurniture = (kind: FurnitureKind, at: Pt): Furniture => {
  const { w, d, h } = CATALOG[kind];
  return { id: uid(), kind, x: Math.round(at.x), y: Math.round(at.y), w, d, h, rot: 0 };
};

/** 牆的兩個表面，n 指向牆外 */
const faces = (walls: WallShape[]) => walls.flatMap(w => [[w.la, w.lb, w.a], [w.ra, w.rb, w.a]].map(([p, q, mid]) => {
  const u = unit(sub(q, p)), n = { x: -u.y, y: u.x };
  return { p, q, n: dot(sub(mid, p), n) > 0 ? { x: -n.x, y: -n.y } : n };
})).filter(f => dist(f.p, f.q) > 1);

/** 拖曳時貼齊平行的牆面與其他傢俱的邊 */
export function snapFurniture(plan: Plan, walls: WallShape[], f: Furniture, tol: number): Pt {
  const r = f.rot * Math.PI / 180, u = { x: Math.cos(r), y: Math.sin(r) }, v = { x: -u.y, y: u.x };
  const edges: { p: Pt; q: Pt; n?: Pt }[] = [...faces(walls), ...plan.furniture.filter(k => k.id !== f.id).flatMap(k => {
    const ps = furniturePolygon(k);
    return ps.map((p, i) => ({ p, q: ps[(i + 1) % 4] }));
  })];
  const shift = (along: Pt, across: Pt, half: number, side: number) => {
    let best = Infinity;
    for (const e of edges) {
      if (Math.abs(dot(unit(sub(e.q, e.p)), across)) > 0.01) continue; // 不平行
      const a = dot(sub(e.p, f), along), b = dot(sub(e.q, f), along);
      if (Math.max(a, b) < -half - tol || Math.min(a, b) > half + tol) continue; // 沒有相鄰
      const s = dot(sub(e.p, f), across);
      if (e.n && dot(e.n, across) * s > 0) continue; // 在牆的背面
      for (const c of e.n ? [s - Math.sign(s) * side] : [s - side, s + side]) if (Math.abs(c) < Math.abs(best)) best = c;
    }
    return Math.abs(best) <= tol ? best : 0;
  };
  const dv = shift(u, v, f.w / 2, f.d / 2), du = shift(v, u, f.d / 2, f.w / 2);
  return { x: f.x + u.x * du + v.x * dv, y: f.y + u.y * du + v.y * dv };
}

/** 改尺寸：貼著牆的那一側不動；都沒貼牆時，寬度從中心、深度從背面起算 */
export function resizeFurniture(walls: WallShape[], f: Furniture, size: { w?: number; d?: number }): Furniture {
  const at = place(f), solid = (x: number, y: number) => walls.some(w => inside(at(x, y), polygonOf(w)));
  const w = size.w ?? f.w, d = size.d ?? f.d, round = itemOf(f.kind)?.circle;
  /** 固定哪一側：-1、1，或 0 為中心 */
  const keep = (lo: boolean, hi: boolean, other: number) => (lo ? -1 : hi ? 1 : other);
  const kx = keep(solid(-f.w / 2 - 5, 0), solid(f.w / 2 + 5, 0), 0);
  const ky = keep(solid(0, -f.d / 2 - 5), solid(0, f.d / 2 + 5), round ? 0 : -1);
  return { ...f, w, d, ...at(kx * (f.w - w) / 2, ky * (f.d - d) / 2) };
}

/** 轉成背面貼著最近的牆面 */
export function againstWall(walls: WallShape[], f: Furniture): Furniture | null {
  const best = faces(walls).filter(e => dot(sub(f, e.p), e.n) > 0).map(e => ({ e, d: project(f, e.p, e.q).d })).sort((a, b) => a.d - b.d)[0];
  if (!best) return null;
  const { p, q, n } = best.e, u = unit(sub(q, p)), len = dist(p, q), t = dot(sub(f, p), u);
  const s = len <= f.w ? len / 2 : Math.min(len - f.w / 2, Math.max(f.w / 2, t));
  const rot = Math.atan2(-n.x, n.y) * 180 / Math.PI;
  return { ...f, x: p.x + u.x * s + n.x * f.d / 2, y: p.y + u.y * s + n.y * f.d / 2, rot: Number(((rot + 360) % 360).toFixed(3)) };
}
