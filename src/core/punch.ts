import type { Pt } from './types';
import { cross, sub } from './geometry';

const area = (ps: Pt[]) => ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
/** 凸多邊形落在 a→b 左側（side 為 1）或右側（-1）的部分 */
function half(ps: Pt[], a: Pt, b: Pt, side: 1 | -1): Pt[] {
  const u = sub(b, a), d = ps.map(p => cross(u, sub(p, a)) * side), out: Pt[] = [];
  ps.forEach((p, i) => {
    const j = (i + 1) % ps.length, q = ps[j];
    if (d[i] >= 0) out.push(p);
    if ((d[i] > 0 && d[j] < 0) || (d[i] < 0 && d[j] > 0)) { const t = d[i] / (d[i] - d[j]); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
  });
  return out.length > 2 && Math.abs(area(out)) > 1 ? out : [];
}

/** 剪耳法：把任意簡單多邊形切成三角形 */
function triangles(points: Pt[]): Pt[][] {
  const ps = area(points) < 0 ? [...points].reverse() : [...points], out: Pt[][] = [];
  const within = (p: Pt, a: Pt, b: Pt, c: Pt) => cross(sub(b, a), sub(p, a)) > 1e-6 && cross(sub(c, b), sub(p, b)) > 1e-6 && cross(sub(a, c), sub(p, c)) > 1e-6;
  while (ps.length > 3) {
    let i = ps.findIndex((b, k) => {
      const a = ps.at(k - 1)!, c = ps[(k + 1) % ps.length];
      return cross(sub(b, a), sub(c, b)) > 1e-6 && !ps.some(p => p !== a && p !== b && p !== c && within(p, a, b, c));
    });
    if (i < 0) i = ps.findIndex((b, k) => Math.abs(cross(sub(b, ps.at(k - 1)!), sub(ps[(k + 1) % ps.length], b))) <= 1e-6); // 同一直線上的點
    if (i < 0) break;
    out.push([ps.at(i - 1)!, ps[i], ps[(i + 1) % ps.length]]);
    ps.splice(i, 1);
  }
  out.push(ps);
  return out.filter(t => Math.abs(area(t)) > 1);
}

/** 從樓板挖掉開口。holes 每一塊都是凸多邊形；沒有碰到時原樣傳回，否則切成幾片凸多邊形 */
export function punch(room: Pt[], holes: Pt[][]): Pt[][] {
  const box = (ps: Pt[]) => [Math.min(...ps.map(p => p.x)), Math.min(...ps.map(p => p.y)), Math.max(...ps.map(p => p.x)), Math.max(...ps.map(p => p.y))];
  const r = box(room), near = holes.filter(h => { const b = box(h); return b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1]; });
  if (!near.length) return [room];
  let pieces = triangles(room);
  for (const h of near) {
    const ring = area(h) < 0 ? [...h].reverse() : h;
    pieces = pieces.flatMap(piece => {
      let left = piece;
      const out: Pt[][] = [];
      ring.forEach((a, i) => {
        if (!left.length) return;
        const b = ring[(i + 1) % ring.length], cut = half(left, a, b, -1);
        if (cut.length) out.push(cut);
        left = half(left, a, b, 1);
      });
      return left.length ? out : [piece]; // 沒有真的重疊就不要切碎
    });
  }
  return pieces;
}
