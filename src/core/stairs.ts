import type { Furniture, Pt } from './types';
import { dist, lerp } from './geometry';
import type { Box } from './catalog';

export type StairKind = 'straight' | 'mid' | 'L' | 'Lfan' | 'U' | 'Ufan' | 'C' | 'arc' | 'spiral';
type Size = Pick<Furniture, 'w' | 'd' | 'h' | 'steps' | 'run'>;
/** 扶手的一段；from、to 是兩端在第幾階的高度 */
interface Rail { a: Pt; b: Pt; from: number; to: number }
export interface Flight {
  /** 級數：要跨幾次才到上一層，踏板比它少一片 */
  n: number;
  /** 級高，以及走的那條線上的級深 */
  rise: number; going: number;
  /** 梯寬；直梯與折返梯由總寬決定 */
  run: number;
  /** 踏板與平台，由下往上。座標從左後角算起 */
  treads: Pt[][];
  /** 上樓時走的路線 */
  path: Pt[];
  rails: Rail[];
}

/** 轉彎處佔掉幾片踏板 */
const TURN: Record<StairKind, number> = { straight: 0, mid: 1, L: 1, Lfan: 3, U: 1, Ufan: 6, C: 2, arc: 0, spiral: 0 };
const FLIGHTS: Record<StairKind, number> = { straight: 1, mid: 2, L: 2, Lfan: 2, U: 2, Ufan: 2, C: 3, arc: 5, spiral: 5 };
/** 可以另外設定梯寬的 */
export const hasRun = (k: StairKind) => k === 'L' || k === 'Lfan' || k === 'C' || k === 'arc';
export const MAX_STEPS = 60;
export const minSteps = (k: StairKind) => TURN[k] + FLIGHTS[k] + 1;
/** 沒指定時，每階約 17.5 公分 */
export const stepsOf = (k: StairKind, f: Pick<Furniture, 'h' | 'steps'>) => Math.min(MAX_STEPS, Math.max(minSteps(k), Math.round(f.steps ?? f.h / 175)));

const add = (p: Pt, u: Pt, k: number): Pt => ({ x: p.x + u.x * k, y: p.y + u.y * k });
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const UP = { x: 0, y: -1 }, DOWN = { x: 0, y: 1 }, RIGHT = { x: 1, y: 0 }, LEFT = { x: -1, y: 0 };
const INSET = 30;

/** 以 c 為軸心，把矩形在 a0–a1 之間切成 k 片扇形踏板 */
function fan(c: Pt, a0: number, a1: number, k: number, [x0, y0, x1, y1]: number[]): Pt[][] {
  const ray = (a: number): Pt => {
    const u = { x: Math.cos(a), y: Math.sin(a) };
    const t = Math.min(...[[u.x, x0 - c.x, x1 - c.x], [u.y, y0 - c.y, y1 - c.y]].map(([v, lo, hi]) => (Math.abs(v) < 1e-9 ? Infinity : (v > 0 ? hi : lo) / v)));
    return add(c, u, t);
  };
  const corners = rect(x0, y0, x1, y1).map(p => { let a = Math.atan2(p.y - c.y, p.x - c.x); while (a < a0 - 1e-6) a += Math.PI * 2; return { p, a }; }).sort((p, q) => p.a - q.a);
  return Array.from({ length: k }, (_, i) => {
    const s = a0 + (a1 - a0) * i / k, e = a0 + (a1 - a0) * (i + 1) / k;
    return [c, ray(s), ...corners.filter(q => q.a > s + 1e-6 && q.a < e - 1e-6).map(q => q.p), ray(e)];
  });
}

export function flightOf(kind: StairKind, f: Size): Flight {
  const { w, d, h } = f, n = stepsOf(kind, f), total = n - 1, left = total - TURN[kind];
  const treads: Pt[][] = [], rails: Rail[] = [], goings: number[] = [];
  let run = w;
  /** 一段直的：從 o 往 u 走，v 為梯寬方向；扶手在 v 的遠端（轉彎的內側） */
  const go = (o: Pt, u: Pt, v: Pt, s: number, len: number, k: number) => {
    const i0 = treads.length, a = add(o, v, s - Math.min(INSET, s / 4));
    for (let i = 0; i < k; i++) { const p = add(o, u, len * i / k), q = add(o, u, len * (i + 1) / k); treads.push([p, q, add(q, v, s), add(p, v, s)]); }
    rails.push({ a, b: add(a, u, len), from: i0 + 1, to: i0 + k + 1 });
    goings.push(len / k);
  };
  const turn = Math.min(f.run ?? 900, Math.min(w, d) * 0.6);
  let path: Pt[];
  if (kind === 'straight') {
    go({ x: 0, y: d }, UP, RIGHT, w, d, total);
    path = [{ x: w / 2, y: d }, { x: w / 2, y: 0 }];
  } else if (kind === 'mid') {
    const land = Math.min(w, d * 0.3), a = Math.ceil(left / 2), step = (d - land) / left, y = d - step * a;
    go({ x: 0, y: d }, UP, RIGHT, w, step * a, a);
    rails.push({ a: { x: w - INSET, y }, b: { x: w - INSET, y: y - land }, from: treads.length + 1, to: treads.length + 1 });
    treads.push(rect(0, y - land, w, y));
    go({ x: 0, y: y - land }, UP, RIGHT, w, step * (left - a), left - a);
    path = [{ x: w / 2, y: d }, { x: w / 2, y: 0 }];
  } else if (kind === 'L' || kind === 'Lfan') {
    const s = run = turn, A = d - s, B = w - s, a = Math.min(left - 1, Math.max(1, Math.round(left * A / (A + B))));
    go({ x: 0, y: d }, UP, RIGHT, s, A, a);
    if (kind === 'L') treads.push(rect(0, 0, s, s)); else treads.push(...fan({ x: s, y: s }, Math.PI, Math.PI * 1.5, 3, [0, 0, s, s]));
    go({ x: s, y: 0 }, RIGHT, DOWN, s, B, left - a);
    path = [{ x: s / 2, y: d }, { x: s / 2, y: s / 2 }, { x: w, y: s / 2 }];
  } else if (kind === 'U' || kind === 'Ufan') {
    const s = run = (w - Math.min(100, w * 0.06)) / 2, land = Math.min(s, d * 0.5), a = Math.ceil(left / 2), b = left - a, step = (d - land) / a;
    go({ x: 0, y: d }, UP, RIGHT, s, d - land, a);
    if (kind === 'U') treads.push(rect(0, 0, w, land)); else treads.push(...fan({ x: w / 2, y: land }, Math.PI, Math.PI * 2, 6, [0, 0, w, land]));
    go({ x: w, y: land }, DOWN, LEFT, s, step * b, b);
    path = [{ x: s / 2, y: d }, { x: s / 2, y: land / 2 }, { x: w - s / 2, y: land / 2 }, { x: w - s / 2, y: land + step * b }];
  } else if (kind === 'C') {
    const s = run = Math.min(turn, w * 0.4), A = d - s, B = w - s * 2, b = Math.min(left - 2, Math.max(1, Math.round(left * B / (A * 2 + B)))), a = Math.ceil((left - b) / 2), c = left - a - b;
    go({ x: 0, y: d }, UP, RIGHT, s, A, a);
    treads.push(rect(0, 0, s, s));
    go({ x: s, y: 0 }, RIGHT, DOWN, s, B, b);
    treads.push(rect(w - s, 0, w, s));
    go({ x: w, y: s }, DOWN, LEFT, s, A * c / a, c);
    path = [{ x: s / 2, y: d }, { x: s / 2, y: s / 2 }, { x: w - s / 2, y: s / 2 }, { x: w - s / 2, y: s + A * c / a }];
  } else {
    // 弧形梯與旋轉梯：踏板沿著橢圓排
    const arc = kind === 'arc', s = run = arc ? turn : w / 2, c = arc ? { x: w, y: d } : { x: w / 2, y: d / 2 }, rx = arc ? w : w / 2, ry = arc ? d : d / 2;
    const start = arc ? Math.PI : Math.PI / 2, sweep = arc ? Math.PI / 2 : Math.PI * 2 * Math.min(1, total / 12);
    const at = (i: number, k: number): Pt => { const t = start + sweep * i / total; return { x: c.x + Math.cos(t) * (rx - k), y: c.y + Math.sin(t) * (ry - k) }; };
    const inner = arc ? s : Math.min(rx, ry) - Math.min(60, rx * 0.1), edge = arc ? s - INSET : INSET, walk = arc ? s / 2 : rx * 0.35;
    for (let i = 0; i < total; i++) {
      treads.push([at(i, inner), at(i, 0), ...(arc ? [] : [at(i + 0.5, 0)]), at(i + 1, 0), at(i + 1, inner)]);
      rails.push({ a: at(i, edge), b: at(i + 1, edge), from: i + 1, to: i + 2 });
    }
    goings.push(dist(at(0, walk), at(1, walk)));
    path = Array.from({ length: total * 2 + 1 }, (_, i) => at(i / 2, walk));
  }
  return { n, rise: h / n, going: Math.min(...goings), run, treads, path, rails };
}

/** 立體：踏板、底座與斜的扶手 */
export function makeStair(b: Box, kind: StairKind, f: Size) {
  const { treads, rails, rise, n } = flightOf(kind, f), high = Math.min(850, f.h * 0.6);
  treads.forEach((ps, i) => {
    const top = rise * (i + 1), thin = Math.min(30, rise / 2);
    b.poly(ps, Math.max(0, top - rise - 150), top - thin, 'white', { hide: true });
    b.poly(ps, top - thin, top, 'wood');
  });
  if (kind === 'spiral') b.disc(f.w / 2, f.d / 2, Math.min(60, f.w * 0.05), 0, rise * n, 'metal');
  for (const r of rails) {
    const len = dist(r.a, r.b), t = Math.min(20, f.w / 20);
    if (len < 1) continue;
    const u = { x: (r.b.x - r.a.x) / len, y: (r.b.y - r.a.y) / len }, v = { x: -u.y, y: u.x }, up = (r.to - r.from) * rise / len;
    const box = (p: Pt, q: Pt, k: number) => [add(p, v, k), add(q, v, k), add(q, v, -k), add(p, v, -k)];
    const mid = (r.from + r.to) / 2 * rise + high;
    b.poly(box(r.a, r.b, t), mid, mid + 50, 'metal', { tilt: { x: u.x * up, y: u.y * up } });
    const k = Math.max(1, Math.round(len / 260));
    for (let i = 0; i < k; i++) {
      const s = (i + 0.5) / k, p = lerp(r.a, r.b, s), at = r.from + (r.to - r.from) * s;
      b.poly(box(add(p, u, -12), add(p, u, 12), 12), (Math.floor(at - 1e-6)) * rise, at * rise + high, 'metal', { hide: true });
    }
  }
}
