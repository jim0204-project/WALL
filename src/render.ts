import type { AreaBasis, Beam, Column, Plan, Pt, Settings } from './core/types';
import { dist, lerp, sub, unit } from './core/geometry';
import { computeShape, inside, polygonOf, wallLength, type Shape } from './core/shape';
import { fmtArea, fmtLen } from './core/units';
import { along, placeOpening } from './core/openings';
import { underToWorld, type UnderData } from './core/trace';
import { furniturePolygon, itemOf, partPolygon, partsOf } from './core/furniture';
import { angleOf, handlesOf, type HandleKind } from './core/handles';
import type { Snap } from './core/snap';
import type { Selection } from './store';

export interface View { x: number; y: number; s: number }
export const toScreen = (v: View, p: Pt): Pt => ({ x: (p.x - v.x) * v.s, y: (p.y - v.y) * v.s });
export const toWorld = (v: View, p: Pt): Pt => ({ x: p.x / v.s + v.x, y: p.y / v.s + v.y });

export const COLOR = { paper: '#0640a7', wall: '#ffffff', accent: '#ffc83d', beam: '#8fd3ff', dim: '#ffe9a8', column: '#c9dcff', furniture: '#b8e6d2' };
const FONT = '"PingFang TC","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif';

const cache = new WeakMap<Plan, Partial<Record<AreaBasis, Shape>>>();
export function shapeOf(plan: Plan, basis: AreaBasis): Shape {
  let e = cache.get(plan);
  if (!e) cache.set(plan, (e = {}));
  return (e[basis] ??= computeShape(plan, basis));
}

export function columnPolygon(c: Column): Pt[] {
  const r = c.rot * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const x = (i * c.w) / 2, y = (j * c.d) / 2;
    return { x: c.x + x * cos - y * sin, y: c.y + x * sin + y * cos };
  });
}
export function beamPolygon(b: Beam): Pt[] {
  const d = unit(sub(b.p2, b.p1)), h = b.width / 2, n = { x: -d.y * h, y: d.x * h };
  return [
    { x: b.p1.x + n.x, y: b.p1.y + n.y }, { x: b.p2.x + n.x, y: b.p2.y + n.y },
    { x: b.p2.x - n.x, y: b.p2.y - n.y }, { x: b.p1.x - n.x, y: b.p1.y - n.y },
  ];
}

const paths = new WeakMap<UnderData, Map<string, Path2D>>();
function underPath(d: UnderData, off: string[]): Path2D {
  let m = paths.get(d);
  if (!m) paths.set(d, (m = new Map()));
  const key = off.join('|');
  let p = m.get(key);
  if (!p) {
    m.clear();
    p = new Path2D();
    for (const l of d.lines) {
      if (off.includes(d.layers[l.layer])) continue;
      p.moveTo(l.pts[0], l.pts[1]);
      for (let i = 2; i < l.pts.length; i += 2) p.lineTo(l.pts[i], l.pts[i + 1]);
    }
    m.set(key, p);
  }
  return p;
}

/** 功能鈕圖示，24×24，中心為原點 */
const ICONS: Record<HandleKind, Path2D> = {
  delete: new Path2D('M-5-5L5 5M5-5L-5 5'),
  copy: new Path2D('M-2-2h8v8h-8zM-5 3v-8h8'),
  rotate: new Path2D('M5.5-1.5A6 6 0 1 0 5 3M6-6v4.5h-4.5'),
  flip: new Path2D('M-6-3H5M2-6L5-3 2 0M6 4H-5M-2 1L-5 4-2 7'),
  resize: new Path2D('M-5-5L5 5M-5-1v-4h4M5 1v4h-4'),
};
export interface Draft { kind: 'wall' | 'beam' | 'dim'; from: Pt; to?: Pt; width: number }
export interface Overlay { sel: Selection; draft?: Draft; snap?: Snap; chain?: Pt | null; fixed?: string; turn?: string; labels?: boolean; held?: HandleKind; under?: UnderData | null; box?: [Pt, Pt] }

export function drawScene(g: CanvasRenderingContext2D, v: View, W: number, H: number, plan: Plan, set: Settings, o: Overlay) {
  const shape = shapeOf(plan, set.areaBasis);
  const S = (p: Pt) => toScreen(v, p);
  const path = (ps: Pt[]) => {
    g.beginPath();
    ps.forEach((p, i) => { const q = S(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
    g.closePath();
  };
  const line = (a: Pt, b: Pt) => { const p = S(a), q = S(b); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); };
  const text = (s: string, x: number, y: number, size: number, color: string, weight = 500, angle = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.strokeStyle = COLOR.paper;
    g.strokeText(s, 0, 0);
    g.fillStyle = color;
    g.fillText(s, 0, 0);
    g.restore();
  };
  /** 沿線方向的文字角度，永遠不會倒過來 */
  const upright = (a: Pt, b: Pt) => {
    const t = Math.atan2(b.y - a.y, b.x - a.x);
    return t > Math.PI / 2 + 0.01 ? t - Math.PI : t <= -Math.PI / 2 + 0.01 ? t + Math.PI : t;
  };

  g.fillStyle = COLOR.paper;
  g.fillRect(0, 0, W, H);

  if (set.showGrid) {
    let step = set.grid > 0 ? set.grid : 100;
    while (step * v.s < 9) step *= step * 5 * v.s < 9 ? 10 : 5;
    const grid = (d: number, alpha: number) => {
      g.strokeStyle = `rgba(120,175,255,${alpha})`;
      g.lineWidth = 1;
      g.beginPath();
      for (let x = Math.ceil(v.x / d) * d; (x - v.x) * v.s < W; x += d) { const q = Math.round((x - v.x) * v.s) + 0.5; g.moveTo(q, 0); g.lineTo(q, H); }
      for (let y = Math.ceil(v.y / d) * d; (y - v.y) * v.s < H; y += d) { const q = Math.round((y - v.y) * v.s) + 0.5; g.moveTo(0, q); g.lineTo(W, q); }
      g.stroke();
    };
    grid(step, 0.16);
    grid(step * 5, 0.24);
  }

  const u = plan.underlay;
  if (u && o.under && !u.hidden) {
    const q = S(u), k = u.scale * v.s;
    g.save();
    g.translate(q.x, q.y);
    g.rotate(u.rot * Math.PI / 180);
    g.scale(k, k);
    g.strokeStyle = `rgba(160,235,215,${u.opacity})`;
    g.lineWidth = 1.2 / k;
    g.stroke(underPath(o.under, u.off ?? []));
    g.restore();
  }

  for (const r of shape.rooms) {
    path(r.points);
    g.fillStyle = o.sel?.type === 'room' && o.sel.id === r.key ? 'rgba(255,200,61,.22)' : 'rgba(255,255,255,.07)';
    g.fill();
  }

  // 大件先畫，椅子塞在桌下時才看得到
  for (const f of [...plan.furniture].sort((a, b) => b.w * b.d - a.w * a.d)) {
    const on = o.sel?.type === 'furniture' && o.sel.id === f.id, fine = Math.max(f.w, f.d) * v.s > 26;
    g.strokeStyle = on ? COLOR.accent : COLOR.furniture;
    g.lineWidth = on ? 2 : 1.1;
    g.fillStyle = on ? '#3f5f8c' : '#174fae';
    for (const ps of fine ? partsOf(f).map(p => partPolygon(f, p)) : [furniturePolygon(f)]) { path(ps); g.fill(); g.stroke(); }
  }

  // 牆：先描邊再填色，讓相鄰牆段之間沒有接縫
  g.lineJoin = 'round';
  for (const pass of [0, 1]) {
    for (const w of shape.walls) {
      const color = (o.sel?.type === 'wall' && o.sel.id === w.wall.id) || o.turn === w.wall.id ? COLOR.accent : COLOR.wall;
      if ((color === COLOR.accent) !== (pass === 1)) continue;
      path(polygonOf(w));
      g.fillStyle = g.strokeStyle = color;
      g.lineWidth = 0.75;
      g.fill();
      g.stroke();
    }
    if (pass === 0) for (const f of shape.fillers) { path(f); g.fillStyle = COLOR.wall; g.fill(); }
  }

  for (const k of plan.openings) {
    const p = placeOpening(plan, k);
    if (!p) continue;
    const t = p.wall.thickness / 2, on = o.sel?.type === 'opening' && o.sel.id === k.id;
    path([along(p, p.s1, t + 2), along(p, p.s2, t + 2), along(p, p.s2, -t - 2), along(p, p.s1, -t - 2)]);
    g.fillStyle = COLOR.paper;
    g.fill();
    g.strokeStyle = on ? COLOR.accent : COLOR.wall;
    g.lineWidth = on ? 2.5 : 1.5;
    for (const s of [p.s1, p.s2]) line(along(p, s, t), along(p, s, -t));
    if (k.kind === 'window') for (const side of [t, 0, -t]) line(along(p, p.s1, side), along(p, p.s2, side));
    else {
      // flip 的第 1 位：鉸鏈在哪一端；第 2 位：往哪一側開
      const near = k.flip & 1 ? p.s2 : p.s1, far = k.flip & 1 ? p.s1 : p.s2, side = k.flip & 2 ? -1 : 1, w = Math.abs(far - near);
      const hinge = along(p, near, side * t), tip = along(p, near, side * (t + w)), shut = along(p, far, side * t), c = S(hinge);
      line(hinge, tip);
      const a0 = Math.atan2(shut.y - hinge.y, shut.x - hinge.x), a1 = Math.atan2(tip.y - hinge.y, tip.x - hinge.x);
      let d = a1 - a0;
      if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
      g.lineWidth = 1;
      g.beginPath(); g.arc(c.x, c.y, w * v.s, a0, a1, d < 0); g.stroke();
    }
  }

  for (const c of plan.columns) {
    const on = o.sel?.type === 'column' && o.sel.id === c.id, q = S(c);
    if (c.shape === 'round') { g.beginPath(); g.arc(q.x, q.y, (c.w / 2) * v.s, 0, 7); } else path(columnPolygon(c));
    g.fillStyle = COLOR.paper;
    g.fill();
    g.fillStyle = on ? 'rgba(255,200,61,.45)' : 'rgba(201,220,255,.4)';
    g.fill();
    g.strokeStyle = on ? COLOR.accent : COLOR.wall;
    g.lineWidth = 2;
    g.stroke();
  }

  for (const b of plan.beams) {
    const on = o.sel?.type === 'beam' && o.sel.id === b.id;
    path(beamPolygon(b));
    g.setLineDash([8, 5]);
    g.strokeStyle = on ? COLOR.accent : COLOR.beam;
    g.lineWidth = on ? 2.5 : 1.5;
    g.stroke();
    g.setLineDash([]);
  }

  const dimension = (a: Pt, b: Pt, color: string) => {
    const p = S(a), q = S(b), d = unit(sub(q, p));
    g.strokeStyle = color;
    g.lineWidth = 1.5;
    line(a, b);
    for (const e of [p, q]) {
      g.beginPath();
      g.moveTo(e.x - d.y * 7, e.y + d.x * 7);
      g.lineTo(e.x + d.y * 7, e.y - d.x * 7);
      g.stroke();
    }
    const m = lerp(p, q, 0.5);
    text(fmtLen(dist(a, b), set), m.x, m.y, 13, color, 700, upright(p, q));
  };
  for (const d of plan.dims) dimension(d.p1, d.p2, o.sel?.type === 'dim' && o.sel.id === d.id ? COLOR.accent : COLOR.dim);

  if (o.labels !== false) {
    if (set.showDims) {
      for (const w of shape.walls) {
        const a = S(w.a), b = S(w.b), s = fmtLen(wallLength(w, set.lengthBasis), set);
        g.font = `600 12px ${FONT}`;
        if (dist(a, b) < g.measureText(s).width + 10) continue;
        // 標在沒有房間的那一側；兩側都有房間就固定一側
        const d = unit(sub(w.b, w.a)), m = lerp(w.a, w.b, 0.5);
        const off = w.wall.thickness / 2 + 11 / v.s;
        const l = { x: m.x - d.y * off, y: m.y + d.x * off }, r = { x: m.x + d.y * off, y: m.y - d.x * off };
        const p = S(shape.rooms.some(k => inside(r, k.points)) && !shape.rooms.some(k => inside(l, k.points)) ? l : r);
        text(s, p.x, p.y, 12, COLOR.dim, 600, upright(a, b));
      }
    }
    if (set.showAngles) {
      for (const c of shape.corners) {
        if (Math.abs(c.deg - 90) < 0.05) continue;
        const p = S(c.at), mid = c.from + c.sweep / 2, R = 24;
        g.strokeStyle = COLOR.beam;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(p.x, p.y, R, c.from, c.from + c.sweep);
        g.stroke();
        text(`${Number(c.deg.toFixed(1))}°`, p.x + Math.cos(mid) * (R + 17), p.y + Math.sin(mid) * (R + 13), 12, COLOR.beam, 600);
      }
    }
    for (const c of plan.columns) {
      const size = c.shape === 'round' ? `柱 Ø${fmtLen(c.w, set)}` : `柱 ${fmtLen(c.w, set)}×${fmtLen(c.d, set)}`;
      const q = S(c);
      if (v.s > 0.03) text(size, q.x, q.y + (Math.max(c.w, c.d) / 2) * v.s + 11, 11, COLOR.column);
    }
    for (const f of plan.furniture) {
      const it = itemOf(f.kind), q = S(f);
      if (it?.tag && f.w * v.s > it.name.length * 11 + 6 && f.d * v.s > 14) text(it.name, q.x, q.y, 11, COLOR.furniture);
    }
    for (const b of plan.beams) {
      const p = S(b.p1), q = S(b.p2), m = lerp(p, q, 0.5);
      if (dist(p, q) > 80) text(`樑 ${fmtLen(b.width, set)}×${fmtLen(b.depth, set)}`, m.x, m.y, 11, COLOR.beam, 500, upright(p, q));
    }
    for (const r of shape.rooms) {
      const p = S(r.at), xs = r.points.map(k => k.x);
      if ((Math.max(...xs) - Math.min(...xs)) * v.s < 56) continue;
      const rows = [...(r.name ? [r.name] : []), ...fmtArea(set.areaBasis === 'net' ? r.net : r.center, set)];
      rows.forEach((s, i) => {
        const name = !!r.name && i === 0;
        text(s, p.x, p.y + (i - (rows.length - 1) / 2) * 18, name ? 15 : 13, COLOR.wall, name ? 700 : 500);
      });
    }
  }

  const handle = (p: Pt, r: number, fill: string) => {
    const q = S(p);
    g.beginPath(); g.arc(q.x, q.y, r, 0, 7);
    g.fillStyle = fill; g.fill();
    g.strokeStyle = COLOR.paper; g.lineWidth = 2; g.stroke();
  };
  const sel = o.sel;
  if (sel?.type === 'wall') {
    const w = shape.walls.find(k => k.wall.id === sel.id);
    if (w) for (const [p, id] of [[w.a, w.wall.a], [w.b, w.wall.b]] as const) {
      handle(p, 9, COLOR.accent);
      if (id === o.fixed) { const q = S(p); g.fillStyle = COLOR.paper; g.fillRect(q.x - 3.5, q.y - 3.5, 7, 7); }
    }
  }
  if (sel?.type === 'node') { const n = plan.nodes.find(k => k.id === sel.id); if (n) handle(n, 9, COLOR.accent); }
  if (sel?.type === 'beam') { const b = plan.beams.find(k => k.id === sel.id); if (b) { handle(b.p1, 9, COLOR.accent); handle(b.p2, 9, COLOR.accent); } }

  if (sel?.type === 'dim') { const d = plan.dims.find(k => k.id === sel.id); if (d) { handle(d.p1, 7, COLOR.accent); handle(d.p2, 7, COLOR.accent); } }
  if (sel && o.labels !== false) {
    for (const h of handlesOf(plan, sel, v.s)) {
      if (o.held && o.held !== h.kind) continue;
      const q = S(h.at);
      g.save();
      g.translate(q.x, q.y);
      g.beginPath(); g.arc(0, 0, 14, 0, 7);
      g.fillStyle = h.kind === 'delete' ? '#c4362b' : '#fff'; g.fill();
      g.strokeStyle = COLOR.paper; g.lineWidth = 2; g.stroke();
      // 縮放的箭頭跟著物件的角度轉
      if (h.kind === 'resize') g.rotate(angleOf(plan, sel) * Math.PI / 180);
      g.strokeStyle = h.kind === 'delete' ? '#fff' : '#072a6b'; g.lineWidth = 2; g.lineCap = 'round';
      g.stroke(ICONS[h.kind]);
      g.restore();
    }
  }

  if (o.box) {
    const [a, b] = o.box;
    path([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]);
    g.fillStyle = 'rgba(255,200,61,.18)';
    g.fill();
    g.strokeStyle = COLOR.accent;
    g.lineWidth = 2;
    g.stroke();
  }
  if (o.chain) handle(o.chain, 8, COLOR.accent);
  if (o.draft?.to) {
    const { from, to, kind, width } = o.draft;
    if (kind === 'dim') dimension(from, to, COLOR.accent);
    else {
      path(beamPolygon({ id: '', p1: from, p2: to, width, depth: 0, bottom: 0 }));
      g.fillStyle = 'rgba(255,200,61,.6)';
      if (kind === 'wall') g.fill();
      g.strokeStyle = COLOR.accent;
      g.lineWidth = 1.5;
      g.stroke();
    }
  }
  if (o.draft) handle(o.draft.from, 6, COLOR.accent);
  if (o.snap) {
    g.strokeStyle = COLOR.accent;
    g.lineWidth = 1;
    g.setLineDash([4, 4]);
    for (const [a, b] of o.snap.guides) line(a, b);
    g.setLineDash([]);
    const q = S(o.snap);
    g.lineWidth = 2.5;
    g.beginPath();
    if (o.snap.kind === 'node') g.rect(q.x - 9, q.y - 9, 18, 18);
    else if (o.snap.kind === 'wall') { g.moveTo(q.x - 9, q.y - 9); g.lineTo(q.x + 9, q.y + 9); g.moveTo(q.x + 9, q.y - 9); g.lineTo(q.x - 9, q.y + 9); }
    else g.arc(q.x, q.y, o.snap.kind === 'column' ? 11 : 5, 0, 7);
    g.stroke();
  }
}

export function bounds(plan: Plan, under?: UnderData | null): [number, number, number, number] | null {
  const ps = [...plan.nodes, ...plan.columns.flatMap(columnPolygon), ...plan.furniture.flatMap(furniturePolygon), ...plan.beams.flatMap(b => [b.p1, b.p2]), ...plan.dims.flatMap(d => [d.p1, d.p2]),
    ...(under && plan.underlay && !plan.underlay.hidden ? [[0, 0], [under.w, 0], [under.w, under.h], [0, under.h]].map(([x, y]) => underToWorld(plan.underlay!, x, y)) : [])];
  if (!ps.length) return null;
  const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
