import { addWall, cross, dist, dot, nodeMap, project, stretchWall, sub, unit, wallsAt } from './geometry';
import { computeShape, wallLength } from './shape';
import type { Snap } from './snap';
import type { LengthBasis, Plan, Pt } from './types';

/** 連續畫的牆：want 記住輸入過的長度，接上下一道牆時轉角才不會吃掉尺寸 */
export interface Run { walls: string[]; want: Record<string, { len: number; fixed: string }> }
export const newRun = (): Run => ({ walls: [], want: {} });
export interface Drawn { plan: Plan; p1: Pt; p2: Pt; /** 新的牆；被別的牆切成幾段時沒有 */ id?: string; len: number; joined: boolean; run: Run }
export interface DrawOptions { thickness: number; height: number; basis: LengthBasis }

const FIT = 1; // 公釐
const nodeAt = (p: Plan, q: Pt) => p.nodes.find(n => dist(n, q) <= FIT);
const go = (p: Pt, u: Pt, l: number): Pt => ({ x: p.x + u.x * l, y: p.y + u.y * l });

/** 一道牆依量測基準的長度；只算兩端相接的牆，拖曳時才夠快 */
export function lengthOf(plan: Plan, id: string, basis: LengthBasis): number {
  const w = plan.walls.find(k => k.id === id)!;
  const near = plan.walls.filter(k => [k.a, k.b].some(n => n === w.a || n === w.b));
  return wallLength(computeShape({ ...plan, walls: near, labels: [] }).walls.find(s => s.wall.id === id)!, basis);
}

/**
 * 從 from 往 to 畫一道牆。typed 是輸入的長度（依量測基準），畫好後標註就是這個數字；
 * 沒輸入時終點就是 to。輸入過長度的前一道牆會跟著延長，抵掉轉角扣去的牆厚。
 */
export function drawWall(plan: Plan, from: Pt, to: Snap, typed: number | null, o: DrawOptions, run: Run): Drawn | null {
  if (dist(from, to) < 10) return null;
  const u = unit(sub(to, from)), free = typed === null ? to : go(from, u, typed);
  const add = (base: Plan, p1: Pt, p2: Pt) => {
    const next = addWall(base, p1, p2, o.thickness, o.height), a = nodeAt(next, p1), b = nodeAt(next, p2);
    return { next, a, b, id: next.walls.find(w => a && b && (w.a === a.id && w.b === b.id || w.a === b.id && w.b === a.id))?.id };
  };
  // 之後又被改過長度的牆，不再維持原本輸入的數字
  const want: Run['want'] = {};
  for (const [id, k] of Object.entries(run.want)) {
    const w = plan.walls.find(m => m.id === id);
    if (w && (w.a === k.fixed || w.b === k.fixed) && Math.abs(lengthOf(plan, id, o.basis) - k.len) <= FIT) want[id] = k;
  }

  /** 方向上剛好在輸入長度附近的端點或牆身：接上去後長度相符就接 */
  const reach = 2 * Math.max(o.thickness, ...plan.walls.map(w => w.thickness));
  const join = (base: Plan, p1: Pt, nodes: boolean) => {
    const pos = nodeMap(base), hits: number[] = [];
    if (nodes) { for (const n of base.nodes) if (Math.abs(cross(u, sub(n, p1))) <= FIT) hits.push(dot(sub(n, p1), u)); } else {
      for (const w of base.walls) {
        const a = pos.get(w.a)!, s = sub(pos.get(w.b)!, a), den = cross(u, s);
        if (Math.abs(den) < 1e-6) continue;
        const l = cross(sub(a, p1), s) / den;
        if (project(go(p1, u, l), a, pos.get(w.b)!).d <= FIT) hits.push(l);
      }
    }
    for (const l of hits.filter(k => k >= typed! - FIT && k <= typed! + reach * 2).sort((a, b) => a - b)) {
      const r = add(base, p1, go(p1, u, l));
      if (r.id && Math.abs(lengthOf(r.next, r.id, o.basis) - typed!) <= FIT) return r;
    }
  };

  let base = plan, r = typed !== null ? join(plan, from, true) : to.kind === 'node' ? add(plan, from, to) : undefined;
  if (!r) {
    let p1 = from, p2: Pt = free;
    const f = nodeAt(plan, from), at = f ? wallsAt(plan, f.id) : [], prev = at.length === 1 && want[at[0].id]?.fixed !== f!.id ? want[at[0].id] : undefined;
    if (f && prev) {
      const id = at[0].id, trial = addWall(plan, from, free, o.thickness, o.height);
      const moved = trial.walls.some(w => w.id === id) ? stretchWall(plan, id, prev.fixed, prev.len - lengthOf(trial, id, o.basis)) : plan;
      const n = moved.nodes.find(k => k.id === f.id);
      if (n && moved.walls.length === plan.walls.length && moved.nodes.length === plan.nodes.length) {
        base = moved; p1 = { x: n.x, y: n.y };
        const pos = nodeMap(base), shift = sub(p1, from);
        p2 = { x: free.x + shift.x, y: free.y + shift.y };
        // 終點在牆身上時沿原方向重新對到那道牆
        const on = typed === null && to.kind === 'wall' ? base.walls.find(w => w.id !== id && project(to, pos.get(w.a)!, pos.get(w.b)!).d <= FIT) : undefined;
        if (on) {
          const a = pos.get(on.a)!, s = sub(pos.get(on.b)!, a), den = cross(u, s), q = go(p1, u, Math.abs(den) > 1e-6 ? cross(sub(a, p1), s) / den : 0);
          p2 = project(q, a, pos.get(on.b)!).d <= FIT ? q : to;
        }
      }
    }
    r = (typed !== null ? join(base, p1, false) : undefined) ?? add(base, p1, p2);
  }

  const { next, a, b, id } = r;
  if (!a || !b) return null;
  const mine = new Set([...run.walls, ...next.walls.filter(w => !base.walls.some(k => k.id === w.id) && (w.a === a.id || w.b === a.id || w.a === b.id || w.b === b.id) && project(nodeMap(next).get(w.a)!, a, b).d <= FIT && project(nodeMap(next).get(w.b)!, a, b).d <= FIT).map(w => w.id)]);
  const span = (p: Plan, k: string) => { const w = p.walls.find(m => m.id === k), pos = nodeMap(p); return w ? dist(pos.get(w.a)!, pos.get(w.b)!) : 0; };
  for (const k of Object.keys(want)) if (Math.abs(span(next, k) - span(base, k)) > FIT) delete want[k]; // 被切開了
  if (id && typed !== null) want[id] = { len: typed, fixed: a.id };

  const done = settle(next, want, mine, o.basis), pos = nodeMap(done), q1 = pos.get(a.id)!, q2 = pos.get(b.id)!;
  return {
    plan: done, p1: { x: q1.x, y: q1.y }, p2: { x: q2.x, y: q2.y }, id, joined: wallsAt(done, b.id).length > 1,
    len: id ? lengthOf(done, id, o.basis) : dist(q1, q2), run: { walls: [...mine], want },
  };
}

/** 讓輸入過長度的牆都回到那個數字；會動到其他人的牆，或互相矛盾時就不調整 */
function settle(plan: Plan, want: Run['want'], mine: Set<string>, basis: LengthBasis): Plan {
  let cur = plan;
  for (let pass = 0; pass < 8; pass++) {
    let still = true;
    for (const [id, k] of Object.entries(want)) {
      const by = k.len - lengthOf(cur, id, basis);
      if (Math.abs(by) < 0.01) continue;
      const next = stretchWall(cur, id, k.fixed, by), old = nodeMap(cur);
      const ok = next.walls.length === cur.walls.length && next.nodes.length === cur.nodes.length
        && next.nodes.every(n => dist(n, old.get(n.id) ?? { x: Infinity, y: 0 }) < 0.001 || wallsAt(cur, n.id).every(w => mine.has(w.id)));
      if (!ok) return plan;
      cur = next; still = false;
    }
    if (still) return cur;
  }
  return plan;
}
