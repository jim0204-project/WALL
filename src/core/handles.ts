import type { Plan, Pt } from './types';
import { dist, dot, lerp, nodeMap, sub, uid, unit } from './geometry';
import type { WallShape } from './shape';
import { itemOf, snapFurniture } from './furniture';
import { normal, shift } from './dims';
import { along, placeOpening } from './openings';

export interface Ref { type: string; id: string }
export type HandleKind = 'delete' | 'copy' | 'rotate' | 'flip' | 'resize';
export interface Handle { kind: HandleKind; at: Pt }
/** 物件的外框：中心、寬度方向與半寬、半深 */
interface Frame { c: Pt; u: Pt; hw: number; hd: number; can: HandleKind[]; /** 只有直徑，從中心縮放 */ round?: boolean }

const KEY = { column: 'columns', beam: 'beams', furniture: 'furniture', dim: 'dims', opening: 'openings' } as const;
type Kind = keyof typeof KEY;
const isKind = (t: string): t is Kind => Object.hasOwn(KEY, t);
const DEG = Math.PI / 180;
const turn360 = (d: number) => Number((((d % 360) + 360) % 360).toFixed(3));
const move = (p: Pt, d: Pt): Pt => ({ x: p.x + d.x, y: p.y + d.y });
const mul = (p: Pt, k: number): Pt => ({ x: p.x * k, y: p.y * k });
const spin = (p: Pt, c: Pt, deg: number): Pt => {
  const cos = Math.cos(deg * DEG), sin = Math.sin(deg * DEG), d = sub(p, c);
  return { x: c.x + d.x * cos - d.y * sin, y: c.y + d.x * sin + d.y * cos };
};

const edit = <T extends { id: string }>(list: T[], id: string, f: (o: T) => T) => list.map(o => (o.id === id ? f(o) : o));

export function frameOf(plan: Plan, ref: Ref): Frame | null {
  if (ref.type === 'column' || ref.type === 'furniture') {
    const c = plan.columns.find(k => ref.type === 'column' && k.id === ref.id), f = plan.furniture.find(k => ref.type === 'furniture' && k.id === ref.id), o = c ?? f;
    if (!o) return null;
    const it = f && itemOf(f.kind), round = c ? c.shape === 'round' : !!it?.circle;
    return { c: o, u: { x: Math.cos(o.rot * DEG), y: Math.sin(o.rot * DEG) }, hw: o.w / 2, hd: o.d / 2, round, can: round && !it?.spin ? ['delete', 'copy', 'resize'] : ['delete', 'copy', 'rotate', 'resize'] };
  }
  if (ref.type === 'beam') {
    const b = plan.beams.find(k => k.id === ref.id);
    return b ? { c: lerp(b.p1, b.p2, 0.5), u: unit(sub(b.p2, b.p1)), hw: dist(b.p1, b.p2) / 2, hd: b.width / 2, can: ['delete', 'copy', 'rotate', 'resize'] } : null;
  }
  if (ref.type === 'dim') {
    const d = plan.dims.find(k => k.id === ref.id);
    return d ? { c: shift(lerp(d.p1, d.p2, 0.5), normal(d.p1, d.p2), d.off ?? 0), u: unit(sub(d.p2, d.p1)), hw: dist(d.p1, d.p2) / 2, hd: 0, can: ['delete', 'copy', 'rotate'] } : null;
  }
  if (ref.type === 'opening') {
    const o = plan.openings.find(k => k.id === ref.id), p = o && placeOpening(plan, o);
    return p ? { c: along(p, (p.s1 + p.s2) / 2), u: p.dir, hw: (p.s2 - p.s1) / 2, hd: p.wall.thickness / 2, can: o.kind === 'door' ? ['delete', 'copy', 'flip', 'resize'] : ['delete', 'copy', 'resize'] } : null;
  }
  return null;
}

/** 四個角的功能鈕。s 為每公釐幾像素；小物件會往外推，按鈕之間至少留 64 像素 */
export function handlesOf(plan: Plan, ref: Ref, s: number): Handle[] {
  const f = frameOf(plan, ref);
  if (!f) return [];
  const x = Math.max(f.hw + 14 / s, 32 / s), y = Math.max(f.hd + 14 / s, 32 / s), v = { x: -f.u.y, y: f.u.x };
  const SIDE: Record<HandleKind, [number, number]> = { delete: [-1, -1], copy: [1, -1], rotate: [-1, 1], flip: [-1, 1], resize: [1, 1] };
  return f.can.map(kind => ({ kind, at: move(f.c, move(mul(f.u, SIDE[kind][0] * x), mul(v, SIDE[kind][1] * y))) }));
}

export function removeItem(plan: Plan, ref: Ref): Plan {
  if (!isKind(ref.type)) return plan;
  const key = KEY[ref.type];
  return { ...plan, [key]: (plan[key] as { id: string }[]).filter(o => o.id !== ref.id) };
}

/** 複製一份。apart 為真時放在旁邊，否則疊在原位（接著拖走）。牆上沒有空位時回傳 null */
export function duplicate(plan: Plan, ref: Ref, apart: boolean): { plan: Plan; id: string } | null {
  const f = frameOf(plan, ref), id = uid();
  if (!f) return null;
  const v = { x: -f.u.y, y: f.u.x };
  const list = <T extends { id: string }>(all: T[], change: (o: T) => T) => [...all, { ...change(all.find(o => o.id === ref.id)!), id }];
  const beside = mul(f.u, apart ? f.hw * 2 + (ref.type === 'column' ? 300 : 0) : 0), below = mul(v, apart ? f.hd * 2 + 300 : 0);
  if (ref.type === 'column') return { id, plan: { ...plan, columns: list(plan.columns, o => ({ ...o, ...move(o, beside) })) } };
  if (ref.type === 'furniture') return { id, plan: { ...plan, furniture: list(plan.furniture, o => ({ ...o, ...move(o, beside) })) } };
  if (ref.type === 'beam') return { id, plan: { ...plan, beams: list(plan.beams, o => ({ ...o, p1: move(o.p1, below), p2: move(o.p2, below) })) } };
  if (ref.type === 'dim') return { id, plan: { ...plan, dims: list(plan.dims, o => ({ ...o, p1: move(o.p1, below), p2: move(o.p2, below) })) } };
  if (!apart) return { id, plan: { ...plan, openings: list(plan.openings, o => o) } };
  const p = placeOpening(plan, plan.openings.find(o => o.id === ref.id)!)!, w = p.s2 - p.s1;
  const taken = plan.openings.map(o => placeOpening(plan, o)).filter(q => q?.wall.id === p.wall.id).map(q => q!);
  // 從兩側依序找第一個放得下的空位
  const spots = taken.flatMap(q => [q.s2 + 100, q.s1 - 100 - w]).filter(s => s >= 0 && s + w <= p.len && taken.every(q => s >= q.s2 || s + w <= q.s1)).sort((a, b) => Math.abs(a - p.s1) - Math.abs(b - p.s1));
  return spots.length ? { id, plan: { ...plan, openings: list(plan.openings, o => ({ ...o, t: (spots[0] + w / 2) / p.len })) } } : null;
}

export function rotateItem(plan: Plan, ref: Ref, deg: number): Plan {
  const f = frameOf(plan, ref);
  if (!f) return plan;
  const ends = <T extends { p1: Pt; p2: Pt }>(o: T): T => ({ ...o, p1: spin(o.p1, f.c, deg), p2: spin(o.p2, f.c, deg) });
  if (ref.type === 'column') return { ...plan, columns: edit(plan.columns, ref.id, o => ({ ...o, rot: turn360(o.rot + deg) })) };
  if (ref.type === 'furniture') return { ...plan, furniture: edit(plan.furniture, ref.id, o => ({ ...o, rot: turn360(o.rot + deg) })) };
  if (ref.type === 'beam') return { ...plan, beams: edit(plan.beams, ref.id, ends) };
  if (ref.type === 'dim') return { ...plan, dims: edit(plan.dims, ref.id, ends) };
  return plan;
}

export const angleOf = (plan: Plan, ref: Ref) => { const f = frameOf(plan, ref); return f ? turn360(Math.atan2(f.u.y, f.u.x) / DEG) : 0; };

/** 旋轉吸附：固定角度、與任一道牆平行或垂直；否則取整數度。回傳要轉的角度 */
export function snapTurn(plan: Plan, ref: Ref, deg: number, step: number): number {
  const now = angleOf(plan, ref), want = now + deg, pos = nodeMap(plan);
  const bases = [[0, step > 0 ? step : 90], ...plan.walls.map(w => { const d = sub(pos.get(w.b)!, pos.get(w.a)!); return [Math.atan2(d.y, d.x) / DEG, 90]; })];
  let best = Math.round(want), gap = 4;
  for (const [a, k] of bases) {
    const q = a + Math.round((want - a) / k) * k;
    if (Math.abs(q - want) < gap) { gap = Math.abs(q - want); best = q; }
  }
  return best - now;
}

/** 拖曳右下角：對角固定不動；d 為手指移動量。靠近牆面或傢俱邊緣時貼齊 */
export function resizeItem(plan: Plan, walls: WallShape[], ref: Ref, d: Pt, tol: number): Plan {
  const f = frameOf(plan, ref);
  if (!f) return plan;
  const v = { x: -f.u.y, y: f.u.x }, dx = dot(d, f.u), dy = dot(d, v);
  // 只想改一個方向時，另一個方向的小晃動不算
  const size = (old: number, change: number, min: number) => (Math.abs(change) < tol * 0.4 ? old : Math.min(10000, Math.max(min, Math.round((old + change) / 10) * 10)));

  if (ref.type === 'opening') {
    const p = placeOpening(plan, plan.openings.find(o => o.id === ref.id)!)!;
    const next = plan.openings.map(o => (o.id === ref.id ? null : placeOpening(plan, o))).filter(q => q?.wall.id === p.wall.id && q.s1 >= p.s2 - 1).map(q => q!.s1);
    const w = Math.min(size(p.s2 - p.s1, dx, 100), Math.min(p.len, ...next) - p.s1);
    return { ...plan, openings: edit(plan.openings, ref.id, o => ({ ...o, width: w, t: (p.s1 + w / 2) / p.len })) };
  }
  if (ref.type === 'beam') {
    const len = Math.max(100, Math.abs(dx) < tol * 0.4 ? f.hw * 2 : Math.round((f.hw * 2 + dx) / 10) * 10), width = Math.min(5000, size(f.hd * 2, dy * 2, 50));
    return { ...plan, beams: edit(plan.beams, ref.id, o => ({ ...o, width, p2: move(o.p1, mul(f.u, len)) })) };
  }
  if (ref.type !== 'column' && ref.type !== 'furniture') return plan;
  const min = ref.type === 'column' ? 50 : 100;
  let w: number, h: number, c: Pt = f.c;
  if (f.round) w = h = size(f.hw * 2, (Math.abs(dx) > Math.abs(dy) ? dx : dy) * 2, min); // 圓形從圓心縮放
  else {
    const corner = move(f.c, move(mul(f.u, f.hw + dx), mul(v, f.hd + dy)));
    const s = sub(snapFurniture(plan, walls, { id: ref.id, kind: '', ...corner, w: 0, d: 0, h: 0, rot: Math.atan2(f.u.y, f.u.x) / DEG }, tol * 0.7), corner);
    const sx = dot(s, f.u), sy = dot(s, v);
    w = Math.abs(sx) > 1e-6 ? Math.max(min, f.hw * 2 + dx + sx) : size(f.hw * 2, dx, min);
    h = Math.abs(sy) > 1e-6 ? Math.max(min, f.hd * 2 + dy + sy) : size(f.hd * 2, dy, min);
    c = move(f.c, move(mul(f.u, w / 2 - f.hw), mul(v, h / 2 - f.hd)));
  }
  const next = { x: c.x, y: c.y, w, d: h };
  return ref.type === 'column'
    ? { ...plan, columns: edit(plan.columns, ref.id, o => ({ ...o, ...next })) }
    : { ...plan, furniture: edit(plan.furniture, ref.id, o => ({ ...o, ...next })) };
}
