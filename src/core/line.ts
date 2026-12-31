import { dist, dot, nodeMap, project, sub, unit } from './geometry';
import type { Snap } from './snap';
import type { Plan, Pt } from './types';

const rad = (deg: number) => deg * Math.PI / 180;

/** 畫面上的角度：向右 0°，逆時針增加（畫面的 y 向下） */
export function degOf(a: Pt, b: Pt): number {
  const deg = Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI;
  return deg < -0.05 ? deg + 360 : Math.abs(deg);
}

/** 解析輸入的角度；看不懂就回傳 null */
export function parseDeg(text: string): number | null {
  const t = text.trim();
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

/**
 * 畫牆的終點。輸入過的長度、角度固定，沒輸入的跟著游標。
 * to 是游標吸附後的位置，raw 是游標本身；觸控沒有游標，兩個都是 null，要長度與角度都有才算得出來。
 */
export function lineEnd(plan: Plan, from: Pt, to: Snap | null, raw: Pt | null, len: number | null, deg: number | null, grid: number): Snap | null {
  if (len === null && deg === null) return to;
  let u: Pt, l: number;
  if (deg !== null) {
    u = { x: Math.cos(rad(deg)), y: -Math.sin(rad(deg)) };
    if (len !== null) l = len;
    else {
      if (!raw) return null;
      const along = Math.abs(dot(sub(raw, from), u));
      l = (grid > 0 && Math.round(along / grid) * grid) || along;
    }
  } else {
    if (!to) return null;
    u = dist(from, to) > 1 ? unit(sub(to, from)) : { x: 1, y: 0 };
    l = len!;
  }
  const p = { x: from.x + u.x * l, y: from.y + u.y * l }, pos = nodeMap(plan);
  const n = plan.nodes.find(k => dist(k, p) <= 1);
  if (n) return { x: n.x, y: n.y, kind: 'node', guides: [] };
  const onWall = plan.walls.some(w => project(from, pos.get(w.a)!, pos.get(w.b)!).d > 1 && project(p, pos.get(w.a)!, pos.get(w.b)!).d <= 1);
  return { ...p, kind: onWall ? 'wall' : 'free', guides: [] };
}
