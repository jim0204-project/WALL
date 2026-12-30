import type { Plan, Pt, Settings } from './types';
import { cross, dist, dot, nodeMap, otherEnd, project, sub, unit, wallsAt } from './geometry';

export type SnapKind = 'node' | 'column' | 'under' | 'wall' | 'align' | 'angle' | 'grid' | 'free';
export interface Snap extends Pt { kind: SnapKind; guides: [Pt, Pt][] }
export interface SnapOptions {
  /** 吸附距離（公釐），由螢幕像素換算 */
  tol: number;
  settings: Settings;
  /** 從這一點拉出：啟用角度吸附 */
  from?: Pt;
  /** 正在移動的節點，不能吸附自己 */
  skip?: Set<string>;
  /** 找最近的底圖端點 */
  under?: (p: Pt) => Pt | undefined;
}

const roundTo = (v: number, g: number) => (g > 0 ? Math.round(v / g) * g : v);

/** 順序：端點 → 柱心 → 固定角度（含與牆、對齊線的交點）→ 牆身 → 水平垂直對齊 → 格線 */
export function snapPoint(plan: Plan, p: Pt, o: SnapOptions): Snap {
  const { tol, settings, from, skip } = o;
  const pos = nodeMap(plan);
  const nodes = plan.nodes.filter(n => !skip?.has(n.id) && !(from && dist(n, from) < 1));
  const near = <T extends Pt>(list: T[]) =>
    list.map(n => ({ n, d: dist(n, p) })).filter(e => e.d <= tol).sort((a, b) => a.d - b.d)[0]?.n;

  const n = near(nodes);
  if (n) return { x: n.x, y: n.y, kind: 'node', guides: [] };
  const c = near(plan.columns);
  if (c) return { x: c.x, y: c.y, kind: 'column', guides: [] };
  const v0 = o.under?.(p);
  if (v0 && !(from && dist(v0, from) < 1)) return { x: v0.x, y: v0.y, kind: 'under', guides: [] };

  const walls = plan.walls.filter(w => !skip?.has(w.a) && !skip?.has(w.b));
  let body: { q: Pt; d: number; a: Pt; b: Pt } | undefined;
  for (const w of walls) {
    const a = pos.get(w.a)!, b = pos.get(w.b)!, r = project(p, a, b);
    if (from && Math.abs(cross(unit(sub(b, a)), sub(from, a))) < 1) continue; // 起點就在這條線上
    if (r.d <= Math.max(tol, w.thickness / 2) && (!body || r.d < body.d)) body = { q: r.q, d: r.d, a, b };
  }

  if (from && dist(from, p) > 1) {
    const v = sub(p, from);
    const dirs: number[] = [];
    if (settings.angleStep > 0) for (let a = 0; a < 360; a += settings.angleStep) dirs.push(a * Math.PI / 180);
    const base = plan.nodes.find(m => dist(m, from) < 1);
    if (base && settings.angleStep > 0) {
      for (const w of wallsAt(plan, base.id)) {
        const far = pos.get(otherEnd(w, base.id))!;
        const a = Math.atan2(far.y - base.y, far.x - base.x);
        for (let k = 0; k < 4; k++) dirs.push(a + k * Math.PI / 2);
      }
    }
    let best: { u: Pt; off: number } | undefined;
    for (const a of dirs) {
      const u = { x: Math.cos(a), y: Math.sin(a) };
      if (dot(u, v) <= 0) continue;
      const off = Math.abs(cross(u, v));
      if (off <= tol && (!best || off < best.off - 1e-6)) best = { u, off };
    }
    if (best) {
      const { u } = best;
      const on = (l: number): Pt => ({ x: from.x + u.x * l, y: from.y + u.y * l });
      const len = dot(u, v);
      if (body) {
        const s = sub(body.b, body.a), den = cross(u, s);
        if (Math.abs(den) > 1e-6) {
          const q = on(cross(sub(body.a, from), s) / den);
          if (dist(q, p) <= tol * 1.5 && project(q, body.a, body.b).d < 1) return { ...q, kind: 'wall', guides: [[from, q]] };
        }
      } else {
        let al: { l: number; n: Pt; d: number } | undefined;
        for (const m of nodes) {
          for (const l of [Math.abs(u.x) > 0.2 ? (m.x - from.x) / u.x : NaN, Math.abs(u.y) > 0.2 ? (m.y - from.y) / u.y : NaN]) {
            const d = Math.abs(l - len);
            if (l > 1 && d <= tol && (!al || d < al.d)) al = { l, n: m, d };
          }
        }
        if (al) { const q = on(al.l); return { ...q, kind: 'align', guides: [[from, q], [al.n, q]] }; }
        const q = on(roundTo(len, settings.grid) || len);
        return { ...q, kind: 'angle', guides: [[from, q]] };
      }
    }
  }

  if (body) {
    // 沿牆的位置取格線間距（從較近的一端量），避免出現零碎尺寸
    const [e, f] = dist(body.q, body.a) <= dist(body.q, body.b) ? [body.a, body.b] : [body.b, body.a];
    const u = unit(sub(f, e)), l = roundTo(dist(e, body.q), settings.grid <= tol * 2 ? settings.grid : 0);
    return { x: e.x + u.x * l, y: e.y + u.y * l, kind: 'wall', guides: [] };
  }

  const ax = nodes.filter(m => Math.abs(m.x - p.x) <= tol).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
  const ay = nodes.filter(m => Math.abs(m.y - p.y) <= tol).sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y))[0];
  const g = settings.grid;
  const fine = g > 0 && g <= tol * 2 ? g : 0; // 格線太疏時不強迫吸附
  const q = { x: ax ? ax.x : roundTo(p.x, fine), y: ay ? ay.y : roundTo(p.y, fine) };
  if (ax || ay) return { ...q, kind: 'align', guides: [...(ax ? [[ax, q] as [Pt, Pt]] : []), ...(ay ? [[ay, q] as [Pt, Pt]] : [])] };
  return { ...q, kind: fine ? 'grid' : 'free', guides: [] };
}

/** 沿法線平移一組節點時的吸附：對齊其他節點，否則取格線間距 */
export function snapOffset(plan: Plan, moving: Set<string>, n: Pt, d: number, tol: number, grid: number): number {
  let best = Infinity, out = roundTo(d, grid);
  for (const id of moving) {
    const m = plan.nodes.find(k => k.id === id)!;
    for (const s of plan.nodes) {
      if (moving.has(s.id)) continue;
      const v = dot(sub(s, m), n), e = Math.abs(v - d);
      if (e <= tol && e < best) { best = e; out = v; }
    }
  }
  return out;
}
