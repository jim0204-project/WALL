import { tr } from './core/i18n';
import type { AreaBasis, Beam, Column, Furniture, Plan, Pt, Settings } from './core/types';
import { dist, lerp, sub, unit } from './core/geometry';
import { computeShape, inside, polygonOf, type Shape } from './core/shape';
import { fmtArea, fmtLen } from './core/units';
import { along, placeOpening } from './core/openings';
import { underToWorld, type UnderData } from './core/trace';
import { furniturePolygon, itemOf, partPolygon, partsOf, stairsOf } from './core/furniture';
import { angleOf, frameOf, handlesOf, type HandleKind } from './core/handles';
import { dimLine, linesOf, shift, type DimLine } from './core/dims';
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

/** 平面圖上看得到的零件輪廓；物件沒改就沿用 */
const drawn = new WeakMap<Furniture, Pt[][]>();
export function outlineOf(f: Furniture): Pt[][] {
  let ps = drawn.get(f);
  if (!ps) drawn.set(f, (ps = partsOf(f).filter(p => !p.hide).map(p => partPolygon(f, p))));
  return ps;
}
/** 掛在這個高度以上的畫成虛線，表示在頭頂上 */
const OVERHEAD = 1400;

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
/** 畫面上文字的位置（像素），用來點選與拖開 */
export interface Label { type: 'wall' | 'dim' | 'column' | 'beam' | 'room'; id: string; at: Pt; hw: number; ang: number; line?: [Pt, Pt] }
export interface Overlay { sel: Selection; draft?: Draft; snap?: Snap; chain?: Pt | null; fixed?: string; turn?: string; labels?: boolean; hits?: Label[]; held?: HandleKind; under?: UnderData | null; box?: [Pt, Pt]; /** 下一層樓：它的樓梯通到這裡 */ below?: Plan; /** 牆的輪廓淡淡地墊在底下參考 */ guide?: Plan }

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

  const down = (o.below?.furniture ?? []).map(stairsOf).filter(k => k !== null);
  if (o.guide) {
    g.strokeStyle = 'rgba(255,255,255,.3)';
    g.lineWidth = 1;
    g.setLineDash([5, 4]);
    for (const w of shapeOf(o.guide, set.areaBasis).walls) { path(polygonOf(w)); g.stroke(); }
    g.setLineDash([]);
  }

  for (const r of shape.rooms) {
    path(r.points);
    g.fillStyle = o.sel?.type === 'room' && o.sel.id === r.key ? 'rgba(255,200,61,.22)' : 'rgba(255,255,255,.07)';
    g.fill();
  }

  /** 樓梯的走向：從 path 起點畫到終點，箭頭指著走的方向 */
  const walk = (ps: Pt[], color: string) => {
    const q = ps.map(S), b = q.at(-1)!, a = [...q].reverse().find(k => dist(k, b) > 6);
    if (!a) return;
    const u = unit(sub(b, a)), tip = Math.min(9, Math.max(4, v.s * 130));
    g.strokeStyle = color; g.lineWidth = 1.5; g.lineJoin = 'round';
    g.beginPath(); q.forEach((k, i) => (i ? g.lineTo(k.x, k.y) : g.moveTo(k.x, k.y)));
    g.moveTo(b.x - u.x * tip - u.y * tip * 0.6, b.y - u.y * tip + u.x * tip * 0.6); g.lineTo(b.x, b.y); g.lineTo(b.x - u.x * tip + u.y * tip * 0.6, b.y - u.y * tip - u.x * tip * 0.6);
    g.stroke();
  };
  for (const k of down) {
    g.strokeStyle = 'rgba(184,230,210,.55)'; g.lineWidth = 1; g.fillStyle = '#0a3a92';
    for (const ps of k.treads) { path(ps); g.fill(); g.stroke(); }
    walk([...k.path].reverse(), 'rgba(184,230,210,.8)');
  }

  // 大件先畫，椅子塞在桌下時才看得到；掛在上方的最後畫
  const high = (f: Furniture) => (f.z ?? itemOf(f.kind)?.z ?? 0) >= OVERHEAD;
  for (const f of [...plan.furniture].sort((a, b) => +high(a) - +high(b) || b.w * b.d - a.w * a.d)) {
    const on = o.sel?.type === 'furniture' && o.sel.id === f.id, fine = Math.max(f.w, f.d) * v.s > 26, over = high(f), st = stairsOf(f);
    g.strokeStyle = on ? COLOR.accent : COLOR.furniture;
    g.lineWidth = on ? 2 : 1.1;
    g.fillStyle = on ? '#3f5f8c' : '#174fae';
    if (over) g.setLineDash([5, 3]);
    for (const ps of fine ? outlineOf(f) : st?.treads ?? [furniturePolygon(f)]) { path(ps); if (!over) g.fill(); g.stroke(); }
    if (over) g.setLineDash([]);
    if (st) walk(st.path, on ? COLOR.accent : COLOR.furniture);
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
    ruler({ type: 'dim', id: '', a, b, v: { x: 0, y: 0 }, off: 0, base: 0, len: dist(a, b), auto: false }, color);
  };
  /** 工程圖樣式的尺寸線：兩端延伸線、箭頭，數字沿線寫。太短放不下時箭頭改從外側指入、數字移到旁邊 */
  function ruler(l: DimLine, color: string) {
    const s = fmtLen(l.len, set), p = S(shift(l.a, l.v, l.off)), q = S(shift(l.b, l.v, l.off)), L = dist(p, q);
    g.font = `600 12px ${FONT}`;
    const tw = g.measureText(s).width;
    if (l.auto && L < tw + 8) return; // 太擠的短牆不自動標；拉出來過的一定標
    const d = L > 0.01 ? unit(sub(q, p)) : { x: 1, y: 0 }, side = Math.sign(l.off), roomy = L >= tw + 26;
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 1;
    if (Math.abs(l.off) > l.base) for (const e of [l.a, l.b]) line(shift(e, l.v, side * (l.base + 3 / v.s)), shift(e, l.v, l.off + side * 6 / v.s));
    const ext = roomy ? 0 : 14;
    g.beginPath(); g.moveTo(p.x - d.x * ext, p.y - d.y * ext); g.lineTo(q.x + d.x * ext, q.y + d.y * ext); g.stroke();
    for (const [e, k] of [[p, roomy ? 1 : -1], [q, roomy ? -1 : 1]] as const) {
      const x = e.x + d.x * 9 * k, y = e.y + d.y * 9 * k;
      g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(x - d.y * 3, y + d.x * 3); g.lineTo(x + d.y * 3, y - d.x * 3); g.closePath(); g.fill();
    }
    const m = L >= tw + 8 ? lerp(p, q, 0.5) : { x: q.x + d.x * (ext + 6 + tw / 2), y: q.y + d.y * (ext + 6 + tw / 2) }, ang = upright(p, q);
    text(s, m.x, m.y, 12, color, 600, ang);
    if (l.id) o.hits?.push({ type: l.type, id: l.id, at: m, hw: tw / 2, ang, line: [p, q] });
  }
  const chosen = (type: string, id: string) => o.sel?.type === type && o.sel.id === id;
  for (const d of plan.dims) ruler(dimLine(d), chosen('dim', d.id) ? COLOR.accent : COLOR.dim);
  /** 可拖開的文字；拉遠後用引線連回物件 */
  const tag = (type: 'column' | 'beam', id: string, s: string, at: Pt, tagged: Pt | undefined, to: Pt, color: string, ang = 0) => {
    const p = tagged ? { x: at.x + tagged.x * v.s, y: at.y + tagged.y * v.s } : at;
    if (tagged) {
      g.strokeStyle = color; g.lineWidth = 1;
      g.beginPath(); g.moveTo(to.x, to.y); g.lineTo(p.x, p.y); g.stroke();
      g.beginPath(); g.arc(to.x, to.y, 2.5, 0, 7); g.fillStyle = color; g.fill();
    }
    text(s, p.x, p.y, 11, color, 500, tagged ? 0 : ang);
    g.font = `500 11px ${FONT}`;
    o.hits?.push({ type, id, at: p, hw: g.measureText(s).width / 2, ang: tagged ? 0 : ang });
  };

  if (o.labels !== false) {
    if (set.showDims) {
      for (const l of linesOf({ ...plan, dims: [] }, shape, set.lengthBasis, v.s, true)) ruler(l, chosen('wall', l.id) ? COLOR.accent : COLOR.dim);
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
      const size = c.shape === 'round' ? tr('柱 Ø{a}', { a: fmtLen(c.w, set) }) : tr('柱 {a}×{b}', { a: fmtLen(c.w, set), b: fmtLen(c.d, set) });
      const q = S(c);
      if (v.s > 0.03 && !chosen('column', c.id)) tag('column', c.id, size, { x: q.x, y: q.y + (Math.max(c.w, c.d) / 2) * v.s + 11 }, c.tag, q, COLOR.column);
    }
    // 樓梯標出方向：從這層往上寫在起點，從這層往下寫在樓下那座的終點
    const way = (p: Pt, next: Pt, run: number, s: string) => {
      if (run * v.s < 20) return;
      const a = S(p), b = S(next), u = unit(sub(b, a));
      text(s, a.x + u.x * 11, a.y + u.y * 11, 12, COLOR.furniture, 700);
    };
    for (const k of down) way(k.path.at(-1)!, k.path.at(-2)!, k.run, tr('下|stair'));
    for (const f of plan.furniture) { const k = stairsOf(f); if (k) way(k.path[0], k.path[1], k.run, tr('上|stair')); }
    for (const f of plan.furniture) {
      const it = itemOf(f.kind), q = S(f);
      if (!it?.tag || f.d * v.s <= 14) continue;
      const name = tr(it.name);
      g.font = `500 11px ${FONT}`;
      const room = g.measureText(name).width + 6;
      if (f.w * v.s <= room) continue;
      const r = (f.rot * Math.PI) / 180; // 轉向後橫著放不下時，改沿著寬邊寫
      text(name, q.x, q.y, 11, COLOR.furniture, 500, Math.abs(Math.cos(r)) < 0.01 && f.d * v.s > room ? 0 : upright(q, { x: q.x + Math.cos(r), y: q.y + Math.sin(r) }));
    }
    for (const b of plan.beams) {
      const p = S(b.p1), q = S(b.p2), m = lerp(p, q, 0.5);
      if (dist(p, q) > 80 || b.tag) tag('beam', b.id, tr('樑 {a}×{b}', { a: fmtLen(b.width, set), b: fmtLen(b.depth, set) }), m, b.tag, m, COLOR.beam, upright(p, q));
    }
    const boxOf = (ps: Pt[]) => {
      const x = ps.map(k => k.x), y = ps.map(k => k.y), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y);
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: (x1 - x0) / 2, h: (y1 - y0) / 2 };
    };
    const turned = (c: Pt, w: number, h: number, ang: number) => ({ x: c.x, y: c.y, w: Math.abs(Math.cos(ang)) * w + Math.abs(Math.sin(ang)) * h, h: Math.abs(Math.sin(ang)) * w + Math.abs(Math.cos(ang)) * h });
    const busy = [
      ...plan.beams.map(b => { const e = boxOf([S(b.p1), S(b.p2)]), t = (b.width / 2) * v.s; return { ...e, w: Math.max(e.w, t), h: Math.max(e.h, t) }; }),
      ...[...plan.columns, ...plan.furniture].map(c => turned(S(c), (c.w / 2) * v.s, (c.d / 2) * v.s, (c.rot * Math.PI) / 180)),
      ...(o.hits ?? []).map(h => turned(h.at, h.hw, 8, h.ang)),
    ];
    for (const r of shape.rooms) {
      let p = S(r.at);
      const xs = r.points.map(k => k.x);
      if ((Math.max(...xs) - Math.min(...xs)) * v.s < 56) continue;
      const rows = [...(r.name ? [r.name] : []), ...fmtArea(set.areaBasis === 'net' ? r.net : r.center, set)];
      g.font = `600 14px ${FONT}`;
      const hw = Math.max(...rows.map(s => g.measureText(s).width)) / 2, hh = rows.length * 9 + 2;
      if (!r.pin) {
        // 沒擺過位置的面積文字：避開樑、柱、傢俱與其他文字，仍留在房間裡
        const ring = r.points.map(S);
        const spots = [0, 28, 56, 84, 112, 140].flatMap(k => (k ? [[0, k], [0, -k], [k, 0], [-k, 0], [k, k], [-k, k], [k, -k], [-k, -k]] : [[0, 0]])).map(([x, y]) => ({ x: p.x + x, y: p.y + y }));
        p = spots.find(q => [-1, 1].every(i => [-1, 1].every(j => inside({ x: q.x + i * (hw + 4), y: q.y + j * hh }, ring)))
          && !busy.some(b => Math.abs(b.x - q.x) < b.w + hw + 4 && Math.abs(b.y - q.y) < b.h + hh)) ?? p;
      }
      busy.push({ x: p.x, y: p.y, w: hw, h: hh });
      o.hits?.push({ type: 'room', id: r.key, at: p, hw, ang: 0 });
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
  if (sel && o.labels !== false && (sel.type === 'column' || sel.type === 'furniture')) {
    // 選取的物件標出寬與深，放在功能鈕外側
    const f = frameOf(plan, sel);
    if (f) {
      const w = { x: -f.u.y, y: f.u.x }, far = 44 / v.s, at = (i: number, j: number) => shift(shift(f.c, f.u, i * f.hw), w, j * f.hd);
      const one = (a: Pt, b: Pt, n: Pt, len: number) => ruler({ type: 'dim', id: '', a, b, v: n, off: far, base: 0, len, auto: false }, COLOR.accent);
      one(at(-1, -1), at(1, -1), { x: -w.x, y: -w.y }, f.hw * 2);
      if (!f.round) one(at(1, -1), at(1, 1), f.u, f.hd * 2);
    }
  }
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
  const ps = [...plan.nodes, ...plan.columns.flatMap(columnPolygon), ...plan.furniture.flatMap(furniturePolygon), ...plan.beams.flatMap(b => [b.p1, b.p2]), ...plan.dims.flatMap(d => { const l = dimLine(d); return [d.p1, d.p2, shift(l.a, l.v, l.off), shift(l.b, l.v, l.off)]; }),
    ...linesOf({ ...plan, dims: [] }, shapeOf(plan, 'net'), 'net', 1, true).filter(l => !l.auto).flatMap(l => [shift(l.a, l.v, l.off), shift(l.b, l.v, l.off)]),
    ...(under && plan.underlay && !plan.underlay.hidden ? [[0, 0], [under.w, 0], [under.w, under.h], [0, under.h]].map(([x, y]) => underToWorld(plan.underlay!, x, y)) : [])];
  if (!ps.length) return null;
  const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
