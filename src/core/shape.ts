import type { AreaBasis, LengthBasis, Plan, Pt, Wall } from './types';
import { cross, dist, dot, nodeMap, project, sub, unit } from './geometry';

/** 牆的四個角。l 側＝方向 a→b 的 (-dy, dx) 側，r 側為另一側 */
export interface WallShape { wall: Wall; a: Pt; b: Pt; la: Pt; ra: Pt; lb: Pt; rb: Pt }
export interface Room { key: string; points: Pt[]; net: number; center: number; at: Pt; name: string; labelId?: string; pin?: boolean }
export interface Corner { node: string; at: Pt; w1: string; w2: string; deg: number; from: number; sweep: number }
export interface Shape { walls: WallShape[]; fillers: Pt[][]; rooms: Room[]; corners: Corner[] }

export const polygonOf = (s: WallShape): Pt[] => [s.la, s.lb, s.b, s.rb, s.ra, s.a];

const area2 = (ps: Pt[]) => ps.reduce((sum, p, i) => sum + cross(p, ps[(i + 1) % ps.length]), 0);

export function inside(p: Pt, ps: Pt[]): boolean {
  let r = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const a = ps[i], b = ps[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}

/** 找一個離邊界夠遠的點放文字；重心可用就用重心 */
function labelPoint(ps: Pt[]): Pt {
  const edge = (p: Pt) => ps.reduce((m, a, i) => Math.min(m, project(p, a, ps[(i + 1) % ps.length]).d), Infinity);
  const A = area2(ps);
  let cx = 0, cy = 0;
  ps.forEach((p, i) => {
    const q = ps[(i + 1) % ps.length], c = cross(p, q);
    cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  });
  const c = { x: cx / (3 * A), y: cy / (3 * A) };
  const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best = ps[0], bd = -1;
  for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) {
    const p = { x: x0 + ((x1 - x0) * i) / 14, y: y0 + ((y1 - y0) * j) / 14 };
    if (!inside(p, ps)) continue;
    const d = edge(p);
    if (d > bd) { bd = d; best = p; }
  }
  return Number.isFinite(c.x) && inside(c, ps) && edge(c) >= bd * 0.6 ? c : best;
}

interface Half { wall: Wall; from: string; to: string; ang: number; dir: Pt; left: Pt; right: Pt; leftEnd: Pt; rightEnd: Pt }

export function computeShape(plan: Plan, areaBasis: AreaBasis = 'net'): Shape {
  const pos = nodeMap(plan);
  const fillers: Pt[][] = [];
  const corners: Corner[] = [];
  const at = new Map<string, Half[]>();
  const half = new Map<string, Half>();

  for (const w of plan.walls) {
    for (const [from, to] of [[w.a, w.b], [w.b, w.a]]) {
      const n = pos.get(from)!, dir = unit(sub(pos.get(to)!, n)), t = w.thickness / 2;
      const left = { x: n.x - dir.y * t, y: n.y + dir.x * t };
      const right = { x: n.x + dir.y * t, y: n.y - dir.x * t };
      const h: Half = { wall: w, from, to, dir, ang: Math.atan2(dir.y, dir.x), left, right, leftEnd: left, rightEnd: right };
      half.set(`${w.id}>${from}`, h);
      const list = at.get(from) ?? [];
      list.push(h);
      at.set(from, list);
    }
  }

  // 每個節點：依角度排序，相鄰兩牆的面線求交，得到斜接的角
  for (const [id, list] of at) {
    if (list.length < 2) continue;
    list.sort((p, q) => p.ang - q.ang);
    const n = pos.get(id)!;
    list.forEach((h, i) => {
      const k = list[(i + 1) % list.length];
      let sweep = k.ang - h.ang;
      if (sweep <= 1e-9) sweep += Math.PI * 2;
      const den = cross(h.dir, k.dir);
      const p0 = h.left, q0 = k.right;
      let joined = false;
      if (Math.abs(den) > 1e-3) {
        const t = cross(sub(q0, p0), k.dir) / den;
        const p = { x: p0.x + h.dir.x * t, y: p0.y + h.dir.y * t };
        if (dist(p, n) <= 4 * Math.max(h.wall.thickness, k.wall.thickness)) {
          h.leftEnd = p; k.rightEnd = p; joined = true;
        }
      }
      if (!joined && dist(p0, q0) > 0.01) fillers.push([n, p0, q0]);
      const deg = sweep * 180 / Math.PI;
      if (deg < 179.9) corners.push({ node: id, at: n, w1: h.wall.id, w2: k.wall.id, deg, from: h.ang, sweep });
    });
  }

  const walls = plan.walls.map<WallShape>(wall => {
    const s = half.get(`${wall.id}>${wall.a}`)!, e = half.get(`${wall.id}>${wall.b}`)!;
    return { wall, a: pos.get(wall.a)!, b: pos.get(wall.b)!, la: s.leftEnd, ra: s.rightEnd, lb: e.rightEnd, rb: e.leftEnd };
  });

  // 沿著半邊走訪，找出所有封閉的面（面在前進方向的 left 側）
  const seen = new Set<string>();
  const faces: { center: Pt[]; net: Pt[]; ac: number; an: number; keys: string[]; nodes: Set<string> }[] = [];
  for (const [startKey, start] of half) {
    if (seen.has(startKey)) continue;
    const center: Pt[] = [], net: Pt[] = [], keys: string[] = [], nodes = new Set<string>();
    let key = startKey, h = start;
    while (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
      nodes.add(h.from);
      center.push(pos.get(h.from)!);
      const back = half.get(`${h.wall.id}>${h.to}`)!;
      net.push(h.leftEnd, back.rightEnd);
      const ring = at.get(h.to)!;
      const i = ring.indexOf(back);
      h = ring[(i - 1 + ring.length) % ring.length];
      key = `${h.wall.id}>${h.from}`;
    }
    faces.push({ center, net, ac: area2(center) / 2, an: area2(net) / 2, keys, nodes });
  }

  const inner = faces.filter(f => f.ac > 1);
  const outer = faces.filter(f => f.ac <= 1);
  const holes = new Map<(typeof faces)[number], number[]>();
  for (const o of outer) {
    // 房間內獨立的牆（沒接到外圍）：從房間面積扣除
    const host = inner
      .filter(f => ![...o.nodes].some(n => f.nodes.has(n)) && inside(o.center[0], f.center))
      .sort((p, q) => p.ac - q.ac)[0];
    if (host) holes.set(host, [...(holes.get(host) ?? []), areaBasis === 'net' ? o.an : o.ac]);
  }
  const rooms = inner.filter(f => f.an > 1).map<Room>(f => {
    const minus = (holes.get(f) ?? []).reduce((s, v) => s + v, 0);
    const label = plan.labels.find(l => inside(l, f.center));
    return {
      key: [...f.keys].sort()[0], points: f.net,
      net: f.an + (areaBasis === 'net' ? minus : 0), center: f.ac + (areaBasis === 'center' ? minus : 0),
      at: label?.pin && inside(label, f.net) ? { x: label.x, y: label.y } : labelPoint(f.net), name: label?.name ?? '', labelId: label?.id, pin: label?.pin,
    };
  });
  return { walls, fillers, rooms, corners };
}

/** 依量測基準取得牆長 */
export function wallLength(s: WallShape, basis: LengthBasis): number {
  if (basis === 'center') return dist(s.a, s.b);
  const d = unit(sub(s.b, s.a));
  const l = dot(sub(s.lb, s.la), d), r = dot(sub(s.rb, s.ra), d);
  return Math.max(0, basis === 'net' ? Math.min(l, r) : Math.max(l, r));
}
