import type { Node, Plan, Pt, Wall } from './types';

export const MERGE = 1; // 公釐：小於此距離視為同一點
let seq = 0;
export const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const unit = (a: Pt): Pt => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const round = (v: number) => Math.round(v * 1000) / 1000;

/** 點到線段的投影：t 為 0..1，d 為距離 */
export function project(p: Pt, a: Pt, b: Pt) {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  const q = lerp(a, b, t);
  return { t, q, d: dist(p, q) };
}

export const nodeMap = (p: Plan) => new Map(p.nodes.map(n => [n.id, n]));
export const wallsAt = (p: Plan, id: string) => p.walls.filter(w => w.a === id || w.b === id);
export const otherEnd = (w: Wall, id: string) => (w.a === id ? w.b : w.a);

/**
 * 把牆整理成平面圖：
 * 重合端點黏合、端點落在牆身上時分割該牆、兩牆交叉時在交點分割、重疊的牆合併成一道。
 */
export function planarize(plan: Plan): Plan {
  const nodes = plan.nodes.map(n => ({ ...n }));
  let walls = plan.walls.map(w => ({ ...w }));
  let openings = plan.openings;

  for (let pass = 0; pass < 12; pass++) {
    let changed = false;

    // 1. 黏合重合的端點
    const remap = new Map<string, string>();
    for (let i = 0; i < nodes.length; i++) {
      for (let j = nodes.length - 1; j > i; j--) {
        if (dist(nodes[i], nodes[j]) <= MERGE) {
          remap.set(nodes[j].id, nodes[i].id);
          nodes.splice(j, 1);
        }
      }
    }
    const seen = new Map<string, Wall>();
    const kept: Wall[] = [];
    for (const w of walls) {
      const a = remap.get(w.a) ?? w.a;
      const b = remap.get(w.b) ?? w.b;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (a === b) { changed = true; continue; }
      const twin = seen.get(key);
      if (twin) {
        changed = true;
        openings = openings.map(o => (o.wall === w.id ? { ...o, wall: twin.id, t: twin.a === a ? o.t : 1 - o.t } : o));
        continue;
      }
      const next = { ...w, a, b };
      seen.set(key, next);
      kept.push(next);
    }
    walls = kept;

    // 2. 收集每道牆的分割點
    const byId = new Map(nodes.map(n => [n.id, n]));
    const cuts = new Map<string, { t: number; id: string }[]>();
    const addCut = (w: Wall, t: number, id: string) => {
      const list = cuts.get(w.id) ?? [];
      if (!list.some(c => c.id === id)) list.push({ t, id });
      cuts.set(w.id, list);
    };
    for (const w of walls) {
      const a = byId.get(w.a)!, b = byId.get(w.b)!;
      for (const n of nodes) {
        if (n.id === w.a || n.id === w.b) continue;
        const r = project(n, a, b);
        if (r.d <= MERGE && r.t > 0 && r.t < 1) addCut(w, r.t, n.id);
      }
    }
    for (let i = 0; i < walls.length; i++) {
      const u = walls[i], a = byId.get(u.a)!, b = byId.get(u.b)!;
      for (let j = i + 1; j < walls.length; j++) {
        const v = walls[j];
        if (u.a === v.a || u.a === v.b || u.b === v.a || u.b === v.b) continue;
        const c = byId.get(v.a)!, d = byId.get(v.b)!;
        const r = sub(b, a), s = sub(d, c), den = cross(r, s);
        if (Math.abs(den) < 1e-9) continue;
        const t = cross(sub(c, a), s) / den, k = cross(sub(c, a), r) / den;
        if (t <= 0 || t >= 1 || k <= 0 || k >= 1) continue;
        const p = lerp(a, b, t);
        if ([a, b, c, d].some(e => dist(e, p) <= MERGE)) continue; // 端點相接已在上面處理
        let n = nodes.find(m => dist(m, p) <= MERGE);
        if (!n) {
          n = { id: uid(), x: round(p.x), y: round(p.y) };
          nodes.push(n);
          byId.set(n.id, n);
        }
        addCut(u, t, n.id);
        addCut(v, k, n.id);
      }
    }

    if (cuts.size) {
      changed = true;
      walls = walls.flatMap(w => {
        const list = cuts.get(w.id);
        if (!list) return [w];
        const ids = [w.a, ...list.sort((p, q) => p.t - q.t).map(c => c.id), w.b];
        const parts = ids.slice(1).map((id, i) => ({ ...w, id: i === 0 ? w.id : uid(), a: ids[i], b: id }));
        const ts = [0, ...list.map(c => c.t), 1];
        openings = openings.map(o => {
          if (o.wall !== w.id) return o;
          const i = Math.min(parts.length - 1, Math.max(0, ts.findIndex((t, k) => k > 0 && o.t <= t) - 1));
          return { ...o, wall: parts[i].id, t: (o.t - ts[i]) / (ts[i + 1] - ts[i] || 1) };
        });
        return parts;
      });
    }
    if (!changed) break;
  }

  const used = new Set(walls.flatMap(w => [w.a, w.b]));
  const alive = new Set(walls.map(w => w.id));
  return { ...plan, nodes: nodes.filter(n => used.has(n.id)), walls, openings: openings.filter(o => alive.has(o.wall)) };
}

export function addWall(plan: Plan, p1: Pt, p2: Pt, thickness: number, height: number): Plan {
  if (dist(p1, p2) <= MERGE) return plan;
  const a: Node = { id: uid(), x: round(p1.x), y: round(p1.y) };
  const b: Node = { id: uid(), x: round(p2.x), y: round(p2.y) };
  return planarize({
    ...plan,
    nodes: [...plan.nodes, a, b],
    walls: [...plan.walls, { id: uid(), a: a.id, b: b.id, thickness, height }],
  });
}

/** 移動節點；端點剛好在該節點上的手動標註會一起移動 */
export function moveNodes(plan: Plan, moves: Map<string, Pt>): Plan {
  const old = nodeMap(plan);
  const follow = (p: Pt): Pt => {
    for (const [id, to] of moves) {
      const n = old.get(id);
      if (n && dist(n, p) <= MERGE) return { x: round(to.x), y: round(to.y) };
    }
    return p;
  };
  return {
    ...plan,
    nodes: plan.nodes.map(n => {
      const m = moves.get(n.id);
      return m ? { ...n, x: round(m.x), y: round(m.y) } : n;
    }),
    dims: plan.dims.map(d => ({ ...d, p1: follow(d.p1), p2: follow(d.p2) })),
  };
}

/** 節點只剩兩道同規格且共線的牆時，接回成一道 */
export function dissolve(plan: Plan, nodeIds: string[]): Plan {
  let { nodes, walls, openings } = plan;
  for (const id of nodeIds) {
    const at = walls.filter(w => w.a === id || w.b === id);
    if (at.length !== 2) continue;
    const [u, v] = at;
    if (u.thickness !== v.thickness || u.height !== v.height) continue;
    const pos = new Map(nodes.map(n => [n.id, n]));
    const n = pos.get(id)!, p = pos.get(otherEnd(u, id))!, q = pos.get(otherEnd(v, id))!;
    const r = project(n, p, q);
    if (r.d > MERGE || r.t <= 0 || r.t >= 1) continue;
    openings = openings.map(o => {
      const from = o.wall === u.id ? u : o.wall === v.id ? v : null;
      if (!from) return o;
      return { ...o, wall: u.id, t: project(lerp(pos.get(from.a)!, pos.get(from.b)!, o.t), p, q).t };
    });
    walls = walls.filter(w => w !== v).map(w => (w === u ? { ...u, a: p.id, b: q.id } : w));
    nodes = nodes.filter(m => m.id !== id);
  }
  const alive = new Set(walls.map(w => w.id));
  return { ...plan, nodes, walls, openings: openings.filter(o => alive.has(o.wall)) };
}

export function deleteWall(plan: Plan, id: string): Plan {
  const w = plan.walls.find(x => x.id === id);
  if (!w) return plan;
  const walls = plan.walls.filter(x => x.id !== id);
  const used = new Set(walls.flatMap(x => [x.a, x.b]));
  return dissolve({ ...plan, walls, nodes: plan.nodes.filter(n => used.has(n.id)) }, [w.a, w.b]);
}

/** 把一道牆的端點從接點拆開，回傳新的端點 id */
export function detachEnd(plan: Plan, wallId: string, nodeId: string): { plan: Plan; nodeId: string } {
  if (wallsAt(plan, nodeId).length < 2) return { plan, nodeId };
  const n = plan.nodes.find(m => m.id === nodeId)!;
  const id = uid();
  return {
    nodeId: id,
    plan: {
      ...plan,
      nodes: [...plan.nodes, { ...n, id }],
      walls: plan.walls.map(w => w.id !== wallId ? w
        : { ...w, a: w.a === nodeId ? id : w.a, b: w.b === nodeId ? id : w.b }),
    },
  };
}

const parallel = (u: Pt, v: Pt) => Math.abs(cross(unit(u), unit(v))) < 1e-3;

/** 與這道牆接成一直線的所有牆的節點（拖動外牆時整條一起動） */
export function straightRun(plan: Plan, wallId: string): Set<string> {
  const pos = nodeMap(plan);
  const w0 = plan.walls.find(w => w.id === wallId)!;
  const dir = sub(pos.get(w0.b)!, pos.get(w0.a)!);
  const out = new Set([w0.a, w0.b]);
  const queue = [w0.a, w0.b];
  while (queue.length) {
    const id = queue.pop()!;
    for (const w of wallsAt(plan, id)) {
      const o = otherEnd(w, id);
      if (out.has(o) || !parallel(dir, sub(pos.get(o)!, pos.get(id)!))) continue;
      out.add(o);
      queue.push(o);
    }
  }
  return out;
}

/**
 * 改牆長：fixed 端不動，另一端沿牆的方向移動 delta。
 * 接在移動端的牆整道平移，與移動方向平行的牆則伸縮，讓矩形房間維持矩形。
 */
export function stretchWall(plan: Plan, wallId: string, fixed: string, delta: number): Plan {
  const pos = nodeMap(plan);
  const wall = plan.walls.find(w => w.id === wallId);
  if (!wall) return plan;
  const moving = otherEnd(wall, fixed);
  const dir = unit(sub(pos.get(moving)!, pos.get(fixed)!));
  const set = new Set([moving]);
  const queue = [moving];
  let stuck = false;
  while (queue.length) {
    const id = queue.pop()!;
    for (const w of wallsAt(plan, id)) {
      if (w.id === wallId) continue;
      const o = otherEnd(w, id);
      if (set.has(o) || parallel(dir, sub(pos.get(o)!, pos.get(id)!))) continue;
      if (o === fixed) { stuck = true; continue; }
      set.add(o);
      queue.push(o);
    }
  }
  const ids = stuck ? [moving] : [...set];
  const moves = new Map(ids.map(id => {
    const n = pos.get(id)!;
    return [id, { x: n.x + dir.x * delta, y: n.y + dir.y * delta }] as const;
  }));
  return planarize(moveNodes(plan, moves));
}

/** 兩牆夾角（0–180 度） */
export function angleBetween(plan: Plan, nodeId: string, w1: string, w2: string): number {
  const pos = nodeMap(plan), n = pos.get(nodeId)!;
  const d = (id: string) => sub(pos.get(otherEnd(plan.walls.find(w => w.id === id)!, nodeId))!, n);
  const u = d(w1), v = d(w2);
  return Math.abs(Math.atan2(cross(u, v), dot(u, v))) * 180 / Math.PI;
}

/** 設定夾角：fixedWall 不動，turnWall 以共用節點為圓心旋轉，長度不變 */
export function setAngle(plan: Plan, nodeId: string, fixedWall: string, turnWall: string, deg: number): Plan {
  const pos = nodeMap(plan), n = pos.get(nodeId)!;
  const f = sub(pos.get(otherEnd(plan.walls.find(w => w.id === fixedWall)!, nodeId))!, n);
  const farId = otherEnd(plan.walls.find(w => w.id === turnWall)!, nodeId);
  const t = sub(pos.get(farId)!, n);
  const side = cross(f, t) >= 0 ? 1 : -1;
  const a = Math.atan2(f.y, f.x) + side * deg * Math.PI / 180;
  const l = Math.hypot(t.x, t.y);
  return planarize(moveNodes(plan, new Map([[farId, { x: n.x + Math.cos(a) * l, y: n.y + Math.sin(a) * l }]])));
}
