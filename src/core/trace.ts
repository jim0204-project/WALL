import type { Plan, Pt, Underlay } from './types';
import { addWall, cross, dist, dot, sub, unit } from './geometry';

/** 底圖線條：座標為檔案原始單位（y 已翻成向下），Underlay.scale 是每單位幾公釐 */
export interface UnderData { layers: string[]; lines: { layer: number; pts: number[] }[]; w: number; h: number }
export type Seg = [Pt, Pt];

export function underToWorld(u: Underlay, x: number, y: number): Pt {
  const r = u.rot * Math.PI / 180, c = Math.cos(r) * u.scale, s = Math.sin(r) * u.scale;
  return { x: u.x + x * c - y * s, y: u.y + x * s + y * c };
}

const shown = (d: UnderData, u: Underlay) => d.lines.filter(l => !u.off?.includes(d.layers[l.layer]));

export function nearestVertex(d: UnderData, u: Underlay, p: Pt, tol: number): Pt | undefined {
  // 把點換到底圖座標再比，省去逐點轉換
  const r = -u.rot * Math.PI / 180, dx = (p.x - u.x) / u.scale, dy = (p.y - u.y) / u.scale;
  const x = dx * Math.cos(r) - dy * Math.sin(r), y = dx * Math.sin(r) + dy * Math.cos(r), t = tol / u.scale;
  let best = t * t, bx = 0, by = 0, hit = false;
  for (const l of shown(d, u)) for (let i = 0; i < l.pts.length; i += 2) {
    const e = (l.pts[i] - x) ** 2 + (l.pts[i + 1] - y) ** 2;
    if (e < best) { best = e; bx = l.pts[i]; by = l.pts[i + 1]; hit = true; }
  }
  return hit ? underToWorld(u, bx, by) : undefined;
}

/** 取框內的線段（超出的部分裁掉） */
export function segmentsIn(d: UnderData, u: Underlay, a: Pt, b: Pt): Seg[] {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), out: Seg[] = [];
  for (const l of shown(d, u)) {
    let p = underToWorld(u, l.pts[0], l.pts[1]);
    for (let i = 2; i < l.pts.length; i += 2) {
      const q = underToWorld(u, l.pts[i], l.pts[i + 1]), dx = q.x - p.x, dy = q.y - p.y;
      let t0 = 0, t1 = 1, ok = true;
      for (const [k, c] of [[-dx, p.x - x0], [dx, x1 - p.x], [-dy, p.y - y0], [dy, y1 - p.y]]) {
        if (k === 0) { if (c < 0) ok = false; } else if (k < 0) t0 = Math.max(t0, c / k); else t1 = Math.min(t1, c / k);
      }
      if (ok && t1 > t0) out.push([{ x: p.x + dx * t0, y: p.y + dy * t0 }, { x: p.x + dx * t1, y: p.y + dy * t1 }]);
      p = q;
    }
  }
  return out;
}

interface Line { a: Pt; dir: Pt; s0: number; s1: number }

/** 接在同一直線上的線段合成一條 */
function mergeLines(segs: Seg[]): Line[] {
  const out: Line[] = [];
  for (const [p, q] of [...segs].sort((m, n) => dist(...n) - dist(...m))) {
    const len = dist(p, q);
    if (len < 1) continue;
    const dir = unit(sub(q, p));
    const same = out.filter(l => Math.abs(cross(l.dir, dir)) < 0.01 && Math.abs(cross(l.dir, sub(p, l.a))) < 2 && Math.abs(cross(l.dir, sub(q, l.a))) < 2);
    let hit = false;
    for (const l of same) {
      const u = dot(l.dir, sub(p, l.a)), v = dot(l.dir, sub(q, l.a)), lo = Math.min(u, v), hi = Math.max(u, v);
      if (lo <= l.s1 + 2 && hi >= l.s0 - 2) { l.s0 = Math.min(l.s0, lo); l.s1 = Math.max(l.s1, hi); hit = true; break; }
    }
    if (!hit) out.push({ a: p, dir, s0: 0, s1: len });
  }
  return out;
}

export interface Traced { a: Pt; b: Pt; thickness: number }

/** 找出成對的平行線當作牆的兩面，取中線與間距，再把端點接到相鄰的牆 */
export function traceWalls(segs: Seg[], min = 60, max = 400): Traced[] {
  const lines = mergeLines(segs).filter(l => l.s1 - l.s0 >= 100);
  const pairs: { i: number; j: number; d: number; s0: number; s1: number }[] = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const l = lines[i], m = lines[j];
    if (Math.abs(cross(l.dir, m.dir)) > 0.01) continue;
    const off = cross(l.dir, sub(m.a, l.a)), d = Math.abs(off);
    if (d < min || d > max) continue;
    const at = (s: number) => dot(l.dir, sub({ x: m.a.x + m.dir.x * s, y: m.a.y + m.dir.y * s }, l.a));
    const u = at(m.s0), v = at(m.s1), s0 = Math.max(l.s0, Math.min(u, v)), s1 = Math.min(l.s1, Math.max(u, v));
    if (s1 - s0 >= Math.max(150, d)) pairs.push({ i, j, d: off, s0, s1 });
  }
  // 先配最近的一對；同一面線的同一段只能用一次，避免窗戶的多條平行線重複成牆
  pairs.sort((p, q) => Math.abs(p.d) - Math.abs(q.d) || (q.s1 - q.s0) - (p.s1 - p.s0));
  const used = new Map<number, [Pt, Pt][]>();
  const walls: Traced[] = [];
  for (const p of pairs) {
    const l = lines[p.i], n = { x: -l.dir.y, y: l.dir.x };
    const at = (s: number, off: number): Pt => ({ x: l.a.x + l.dir.x * s + n.x * off, y: l.a.y + l.dir.y * s + n.y * off });
    const clash = [p.i, p.j].some(k => (used.get(k) ?? []).some(([a, b]) => {
      const u = dot(l.dir, sub(a, l.a)), v = dot(l.dir, sub(b, l.a));
      return Math.min(p.s1, Math.max(u, v)) - Math.max(p.s0, Math.min(u, v)) > 50;
    }));
    if (clash) continue;
    const a = at(p.s0, p.d / 2), b = at(p.s1, p.d / 2);
    for (const k of [p.i, p.j]) used.set(k, [...(used.get(k) ?? []), [a, b]]);
    walls.push({ a, b, thickness: Math.round(Math.abs(p.d)) });
  }
  // 角落與 T 字：面線只到內角，中線端點還差約半個牆厚
  const orig = walls.map(w => ({ ...w }));
  walls.forEach((w, i) => {
    for (const end of ['a', 'b'] as const) {
      const p = orig[i][end], d = unit(sub(orig[i].b, orig[i].a));
      let best = Infinity;
      orig.forEach((o, j) => {
        if (i === j) return;
        const e = unit(sub(o.b, o.a)), den = cross(d, e);
        if (Math.abs(den) < 0.05) return;
        const t = cross(sub(o.a, p), e) / den, q = { x: p.x + d.x * t, y: p.y + d.y * t };
        const reach = (w.thickness + o.thickness) / 2 / Math.min(1, Math.abs(den) + 0.3) + 20, s = dot(sub(q, o.a), e);
        if (Math.abs(t) <= reach && s >= -reach && s <= dist(o.a, o.b) + reach && Math.abs(t) < best) { best = Math.abs(t); w[end] = q; }
      });
    }
  });
  return walls;
}

export const addTraced = (plan: Plan, walls: Traced[], height: number): Plan =>
  walls.reduce((p, w) => addWall(p, w.a, w.b, w.thickness, height), plan);
