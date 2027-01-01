import { tr } from './core/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Plan, Pt } from './core/types';
import {
  detachEnd, dissolve, dist, dot, lerp, moveNodes, nodeMap, planarize, project, straightRun, sub, uid, unit, wallsAt,
} from './core/geometry';
import { inside, wallLength } from './core/shape';
import { placeOpening, wallUnder } from './core/openings';
import { addTraced, nearestVertex, segmentsIn, traceWalls } from './core/trace';
import { itemOf, onFurniture, snapFurniture } from './core/furniture';
import { floorAt, guideOf, levelOf } from './core/floors';
import { angleOf, duplicate, frameOf, handlesOf, removeItem, resizeItem, rotateItem, snapTurn, type HandleKind } from './core/handles';
import { dragDim, linesOf, newDimOffset } from './core/dims';
import { loadUnder } from './files';
import { snapOffset, snapPoint, type Snap } from './core/snap';
import { drawWall, newRun, type Drawn } from './core/draw';
import { degOf, lineEnd, parseDeg } from './core/line';
import { fmtLen, parseLen, UNIT_NAME } from './core/units';
import { beamPolygon, bounds, columnPolygon, drawScene, shapeOf, toScreen, toWorld, type Draft, type Label, type Overlay, type View } from './render';
import { commit, getState, setState, updateSettings, useStore, type Selection } from './store';

type Act =
  | { kind: 'draw'; start: Pt; origin: Snap; draft: Draft | null }
  | { kind: 'place' }
  | { kind: 'pan'; last: Pt; start: Pt; hit: Selection; moved: boolean }
  | { kind: 'drag'; start: Pt; world: Pt; hit: NonNullable<Selection>; end?: 'p1' | 'p2'; base: Plan; moved: boolean; loose?: string[]; copyOf?: NonNullable<Selection>; grab?: Pt }
  | { kind: 'handle'; fn: HandleKind; start: Pt; world: Pt; on: NonNullable<Selection>; base: Plan; moved: boolean }
  | { kind: 'label'; start: Pt; world: Pt; hit: Label; base: Plan; moved: boolean }
  | { kind: 'pinch'; d: number; mid: Pt; view: View }
  | { kind: 'under'; world: Pt; base: Plan }
  | { kind: 'box'; from: Pt; to: Pt }
  | { kind: 'idle' };

/** 正在拉的牆：len、deg 是使用者打的字，空白就跟著游標 */
interface Line { from: Pt; len: string; deg: string; on: 'len' | 'deg'; used: boolean }
const newLine = (from: Pt): Line => ({ from, len: '', deg: '', on: 'len', used: false });

const SLOP = 7;

/** 目前畫面中央（避開下方面板）對應的平面位置，新傢俱放在這裡 */
export let viewCenter = (): Pt => ({ x: 0, y: 0 });

export function Editor({ fixed, turn, fitKey, covered }: { fixed?: string; turn?: string; fitKey: number; covered: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ x: -800, y: -1200, s: 0.07 });
  const act = useRef<Act | null>(null);
  const live = useRef<Plan | null>(null);
  const snap = useRef<Snap | undefined>(undefined);
  const finger = useRef<Pt | null>(null);
  const pointers = useRef(new Map<string, Pt>());
  const frame = useRef(0);
  const labels = useRef<Label[]>([]);
  const fitted = useRef(false);
  const line = useRef<Line | null>(null);
  const aim = useRef<Snap | null>(null);
  const made = useRef<Drawn | null>(null); // 照現在的輸入與游標會畫出的牆
  const run = useRef(newRun());
  const mouse = useRef<Pt | null>(null); // 滑鼠在畫布上的位置；用手指時是 null
  const hidden = useRef(covered);
  hidden.current = covered;
  const [, tick] = useState(0);
  const [readout, setReadout] = useState('');
  const { project: proj, settings, sel, chain, tool, under, mode, calib } = useStore(s => s);
  const extra = useRef({ fixed, turn });
  extra.current = { fixed, turn };

  const paint = () => {
    frame.current = 0;
    const el = canvas.current;
    if (!el?.clientWidth || !el.clientHeight) return;
    const st = getState(), r = window.devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
    if (el.width !== Math.round(W * r) || el.height !== Math.round(H * r)) { el.width = Math.round(W * r); el.height = Math.round(H * r); }
    const g = el.getContext('2d')!;
    const a = act.current;
    const o: Overlay = {
      sel: st.sel, held: a?.kind === 'handle' && a.moved ? a.fn : undefined, chain: st.tool === 'wall' ? st.chain : null, snap: snap.current,
      draft: made.current ? { kind: 'wall', from: made.current.p1, to: made.current.p2, width: st.settings.wallThickness } : a?.kind === 'draw' && a.draft ? a.draft : st.calib ? { kind: 'dim', from: st.calib.from, to: st.calib.to, width: 0 } : undefined,
      under: st.under, below: floorAt(st.project.plan, levelOf(st.project.plan) - 1), guide: guideOf(st.project.plan), box: a?.kind === 'box' ? [a.from, a.to] : undefined, ...extra.current,
    };
    const plan = live.current ?? st.project.plan;
    g.setTransform(r, 0, 0, r, 0, 0);
    drawScene(g, view.current, W, H, plan, st.settings, { ...o, hits: (labels.current = []) });

    // 放大鏡：手指會擋住端點，把附近畫面放大顯示在手指上方
    const f = finger.current;
    if (f && ((o.draft && !st.calib) || snap.current)) {
      const R = 58, k = 2, up = f.y - 125 > R + 70;
      const c = { x: up ? Math.min(W - R - 8, Math.max(R + 8, f.x)) : f.x < W / 2 ? W - R - 12 : R + 12, y: up ? f.y - 125 : R + 80 };
      const w = toWorld(view.current, f), s = view.current.s * k;
      g.save();
      g.beginPath(); g.arc(c.x, c.y, R, 0, 7); g.clip();
      g.translate(c.x - R, c.y - R);
      drawScene(g, { s, x: w.x - R / s, y: w.y - R / s }, R * 2, R * 2, plan, st.settings, { ...o, labels: false });
      g.restore();
      g.beginPath(); g.arc(c.x, c.y, R, 0, 7);
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
    }
  };
  const redraw = () => { if (!frame.current) frame.current = requestAnimationFrame(paint); };

  const fit = () => {
    const { project: { plan }, under: d } = getState(), guide = guideOf(plan);
    const el = canvas.current!, b = bounds(plan, d) ?? (guide ? bounds(guide) : null);
    const W = el.clientWidth, H = el.clientHeight;
    fitted.current = W > 0 && H > 0; // 畫面還沒有大小時先不算，等 ResizeObserver 再來一次
    if (!fitted.current) return;
    if (!b) { view.current = { s: 0.07, x: -W * 0.15 / 0.07, y: -H * 0.25 / 0.07 }; redraw(); return; }
    const top = 96, bottom = 130, side = 48;
    const s = Math.max(0.004, Math.min(0.5, (W - side * 2) / Math.max(1, b[2] - b[0]), (H - top - bottom) / Math.max(1, b[3] - b[1])));
    view.current = { s, x: (b[0] + b[2]) / 2 - W / 2 / s, y: (b[1] + b[3]) / 2 - (top + (H - top - bottom) / 2) / s };
    redraw();
  };

  useEffect(redraw, [proj, settings, sel, chain, tool, fixed, turn, under, mode, calib]);
  useEffect(fit, [proj.id, fitKey, !!under]);
  useEffect(syncLine, [chain, tool]);
  useEffect(() => {
    viewCenter = () => { const el = canvas.current!; return toWorld(view.current, { x: el.clientWidth / 2, y: el.clientHeight * 0.4 }); };
  }, []);
  // 選取後下方面板會升起：物件或它的功能鈕被蓋住時，或超出畫面時，把圖移到看得見的地方
  useEffect(() => {
    const st = getState(), el = canvas.current!;
    if (!st.sel || act.current) return;
    const at = handlesOf(st.project.plan, st.sel, view.current.s).map(h => toScreen(view.current, h.at));
    if (!at.length) return;
    /** 要移動多少才會落在 low–high 之間；放不下就不勉強 */
    const need = (vs: number[], low: number, high: number) => {
      const over = Math.max(...vs) - high, room = Math.min(...vs) - low;
      return over > 0 ? Math.min(over, Math.max(0, room)) : room < 0 ? Math.max(room, over) : 0;
    };
    const by = need(at.map(q => q.y), 90, (document.querySelector('.bottom .sheet')?.getBoundingClientRect().top ?? el.clientHeight) - 26), bx = need(at.map(q => q.x), 20, el.clientWidth - 20);
    if (Math.abs(by) < 1 && Math.abs(bx) < 1) return;
    const from = view.current, t0 = performance.now();
    let id = requestAnimationFrame(function step(t) {
      if (act.current) return;
      const k = Math.min(1, Math.max(0, (t - t0) / 180));
      const e = k * (2 - k) / from.s;
      view.current = { ...from, x: from.x + bx * e, y: from.y + by * e };
      paint();
      if (k < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [sel, proj.plan]);
  useEffect(() => { loadUnder(); }, [proj.id, proj.plan.underlay?.name]);
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (fitted.current) redraw(); else fit(); });
    ro.observe(canvas.current!);
    // React 的 onWheel 是被動監聽，擋不住瀏覽器縮放，所以自己掛
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = canvas.current!.getBoundingClientRect();
      zoom({ x: e.clientX - r.left, y: e.clientY - r.top }, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
      if (line.current) track();
    };
    const el = canvas.current!;
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', typeLine, true);
    return () => { window.removeEventListener('keydown', typeLine, true); ro.disconnect(); el.removeEventListener('wheel', wheel); cancelAnimationFrame(frame.current); frame.current = 0; };
  }, []);

  function zoom(at: Pt, k: number) {
    const v = view.current, s = Math.min(2, Math.max(0.004, v.s * k)), w = toWorld(v, at);
    view.current = { s, x: w.x - at.x / s, y: w.y - at.y / s };
    redraw();
  }

  const local = (e: React.PointerEvent): Pt => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const tolOf = (touch: boolean) => (touch ? 16 : 11) / view.current.s;

  /** 端點可以吸附到上下層的牆角，以及底圖線條的轉角 */
  const underOf = (tol: number) => {
    const { under: d, project: { plan } } = getState(), u = plan.underlay, guide = guideOf(plan);
    return (p: Pt) => guide?.nodes.filter(n => dist(n, p) <= tol).sort((a, b) => dist(a, p) - dist(b, p))[0] ?? (d && u && !u.hidden ? nearestVertex(d, u, p, tol) : undefined);
  };
  const snapTo = (plan: Plan, p: Pt, tol: number, from?: Pt, skip?: Set<string>) =>
    snapPoint(plan, p, { tol, settings: getState().settings, from, skip, under: underOf(tol * 0.7) });

  /** 選取物件四角的功能鈕；樑與標註的端點靠得更近時讓給端點 */
  function handleAt(p: Pt, touch: boolean): HandleKind | undefined {
    const { project: { plan }, sel: cur, mode: m } = getState();
    if (!cur || m) return;
    const v = view.current, d = (q: Pt) => dist(toScreen(v, q), p);
    const h = handlesOf(plan, cur, v.s).map(k => ({ k, d: d(k.at) })).sort((a, b) => a.d - b.d)[0];
    if (!h || h.d > (touch ? 24 : 16)) return;
    const ends = [...plan.beams, ...plan.dims].find(k => k.id === cur.id);
    return ends && Math.min(d(ends.p1), d(ends.p2)) < h.d ? undefined : h.k.kind;
  }

  /** 尺寸與文字：點在數字上，或尺寸線附近 */
  function labelAt(p: Pt, touch: boolean): Label | undefined {
    const pad = touch ? 10 : 4;
    return labels.current.map(l => {
      const c = Math.cos(l.ang), s = Math.sin(l.ang), x = p.x - l.at.x, y = p.y - l.at.y, tall = l.type === 'room' ? 16 : 8;
      const out = Math.max(Math.abs(x * c + y * s) - l.hw, Math.abs(y * c - x * s) - tall) - pad;
      return { l, d: Math.min(out, l.line ? project(p, ...l.line).d - (touch ? 9 : 5) : Infinity) };
    }).filter(e => e.d <= 0).sort((a, b) => a.d - b.d)[0]?.l;
  }

  function dragLabel(a: Extract<Act, { kind: 'label' }>, w: Pt, tol: number) {
    const { base, hit } = a, d = sub(w, a.world), set = getState().settings, s = view.current.s, shape = shapeOf(base, set.areaBasis);
    if (hit.type === 'wall' || hit.type === 'dim') {
      const lines = linesOf(base, shape, set.lengthBasis, s, set.showDims), me = lines.find(l => l.type === hit.type && l.id === hit.id);
      if (me) live.current = dragDim(base, lines, me, d, tol);
    } else if (hit.type === 'room') {
      const r = shape.rooms.find(k => k.key === hit.id), v = view.current, at = r && { x: v.x + hit.at.x / v.s + d.x, y: v.y + hit.at.y / v.s + d.y };
      if (r && at && inside(at, r.points)) live.current = { ...base, labels: [...base.labels.filter(l => l.id !== r.labelId), { id: r.labelId ?? uid(), name: r.name, ...at, pin: true }] };
    } else {
      // 拖回原位附近就取消引線
      const move = <T extends { id: string; tag?: Pt }>(list: T[]) => list.map(k => {
        if (k.id !== hit.id) return k;
        const tag = { x: Math.round((k.tag?.x ?? 0) + d.x), y: Math.round((k.tag?.y ?? 0) + d.y) };
        return { ...k, tag: Math.hypot(tag.x, tag.y) * s < 14 ? undefined : tag };
      });
      live.current = hit.type === 'column' ? { ...base, columns: move(base.columns) } : { ...base, beams: move(base.beams) };
    }
  }

  function hitTest(p: Pt, touch: boolean): { sel: Selection; end?: 'p1' | 'p2' } {
    const { project: { plan }, settings: set, sel: cur } = getState();
    const v = view.current, w = toWorld(v, p), pad = (touch ? 12 : 6) / v.s;
    const near = (q: Pt, px: number) => dist(toScreen(v, q), p) <= px;
    const pos = nodeMap(plan);
    if (cur?.type === 'wall') {
      const k = plan.walls.find(m => m.id === cur.id);
      for (const id of k ? [k.a, k.b] : []) if (near(pos.get(id)!, touch ? 26 : 14)) return { sel: { type: 'node', id } };
    }
    const beamEnd = (id: string, px: number) => {
      const b = [...plan.beams, ...plan.dims].find(m => m.id === id);
      return b && near(b.p1, px) ? 'p1' as const : b && near(b.p2, px) ? 'p2' as const : undefined;
    };
    if (cur?.type === 'beam' || cur?.type === 'dim') { const end = beamEnd(cur.id, touch ? 26 : 14); if (end) return { sel: cur, end }; }
    for (const k of plan.openings) {
      const m = placeOpening(plan, k), s = m && dot(sub(w, m.a), m.dir);
      if (m && s! >= m.s1 && s! <= m.s2 && Math.abs(m.dir.x * (w.y - m.a.y) - m.dir.y * (w.x - m.a.x)) <= m.wall.thickness / 2 + pad) return { sel: { type: 'opening', id: k.id } };
    }
    for (const c of plan.columns) if (inside(w, columnPolygon(c)) || near(c, 12)) return { sel: { type: 'column', id: c.id } };
    const n = plan.nodes.filter(m => near(m, touch ? 17 : 10)).sort((a, b) => dist(a, w) - dist(b, w))[0];
    if (n) return { sel: { type: 'node', id: n.id } };
    // 疊在一起時（椅子在桌下）優先選目前選取的，再來是較小的
    const mine = (id: string) => cur?.type === 'furniture' && cur.id === id;
    const f = plan.furniture.filter(m => onFurniture(m, w) || (!itemOf(m.kind)?.hollow && near(m, touch ? 14 : 8)))
      .sort((a, b) => +mine(b.id) - +mine(a.id) || a.w * a.d - b.w * b.d)[0];
    if (f) return { sel: { type: 'furniture', id: f.id } };
    const k = plan.walls.map(m => ({ m, d: project(w, pos.get(m.a)!, pos.get(m.b)!).d - m.thickness / 2 }))
      .filter(e => e.d <= pad).sort((a, b) => a.d - b.d)[0];
    if (k) return { sel: { type: 'wall', id: k.m.id } };
    for (const b of plan.beams) if (inside(w, beamPolygon(b)) || project(w, b.p1, b.p2).d <= pad) return { sel: { type: 'beam', id: b.id } };
    const r = shapeOf(plan, set.areaBasis).rooms.find(m => inside(w, m.points));
    return { sel: r ? { type: 'room', id: r.key } : null };
  }

  const say = (a: Pt, b: Pt, len = dist(a, b)) => {
    const s = getState().settings;
    setReadout(`${fmtLen(len, s, true)}${tr('　')}${degOf(a, b).toFixed(1)}°`);
  };

  /** 拉牆的終點：打過的長度與角度固定，其餘跟著 p（畫面位置） */
  function endOf(l: Line, p: Pt | null, tol: number): Snap | null {
    const { project: { plan }, settings: s } = getState(), raw = p && toWorld(view.current, p);
    return lineEnd(plan, l.from, raw && snapTo(plan, raw, tol, l.from), raw, parseLen(l.len, s.lengthUnit), parseDeg(l.deg), s.grid);
  }
  /** 輸入的長度與標註用同一個量測基準 */
  const build = (from: Pt, to: Snap) => {
    const { project: { plan }, settings: s } = getState(), l = line.current;
    return drawWall(plan, from, to, l && l.from === from ? parseLen(l.len, s.lengthUnit) : null, { thickness: s.wallThickness, height: s.wallHeight, basis: s.lengthBasis }, run.current);
  };
  /** 游標、輸入的數字或縮放改變後，重算正在拉的牆 */
  function track() {
    const l = line.current, a = act.current;
    aim.current = l && endOf(l, mouse.current, tolOf(false));
    made.current = l && aim.current && build(l.from, aim.current);
    if (l) snap.current = made.current && aim.current ? { ...aim.current, ...made.current.p2 } : aim.current ?? undefined;
    if (aim.current && a?.kind === 'draw' && a.draft?.kind === 'wall') a.draft.to = aim.current;
    tick(n => n + 1);
    redraw();
  }
  function syncLine() {
    const { chain: from, tool: t } = getState();
    if (t !== 'wall' || !from) { if (!line.current) { made.current = null; return; } line.current = null; snap.current = undefined; } else if (line.current?.from !== from) line.current = newLine(from);
    track();
  }
  /** 用輸入的數字畫出這道牆 */
  function enterLine() {
    const l = line.current, to = made.current?.p2, held = act.current?.kind === 'draw';
    if (!l || !to || !aim.current) return;
    finishLine('wall', l.from, aim.current);
    reset();
    if (held) act.current = { kind: 'idle' };
    // 終點在畫面外時，把圖移到看得見的地方
    const el = canvas.current!, v = view.current, q = toScreen(v, to), into = (k: number, low: number, high: number) => (k < low ? k - low : k > high ? k - high : 0);
    view.current = { ...v, x: v.x + into(q.x, 60, el.clientWidth - 60) / v.s, y: v.y + into(q.y, 170, Math.max(200, el.clientHeight - 300)) / v.s };
    track();
  }
  /** 用滑鼠拉牆時直接打數字：不必先點輸入框，中文輸入法也不會攔走數字 */
  function typeLine(e: KeyboardEvent) {
    const l = line.current;
    if (!l || !mouse.current || hidden.current || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
    const c = /^[\d.]$/.test(e.key) || (e.key === '-' && l.on === 'deg') ? e.key : e.key === 'Process' ? /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] : undefined;
    const typed = !!(l.len || l.deg);
    if (c) {
      const t = l[l.on];
      if (t.length < 8 && !(c === '.' && t.includes('.')) && !(c === '-' && t)) l[l.on] = t + c;
      l.used = true;
    } else if (e.key === 'Backspace' && l.used) l[l.on] = l[l.on].slice(0, -1);
    else if (e.key === 'Tab') l.on = l.on === 'len' ? 'deg' : 'len';
    else if (e.key === 'Escape' && typed) Object.assign(l, { len: '', deg: '', on: 'len' });
    else if (e.key !== 'Enter' || !typed) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Enter') enterLine(); else track();
  }

  function reset() {
    // 複製到一半被取消（例如改成兩指縮放）時，選取回到原件
    if (act.current?.kind === 'drag' && act.current.copyOf) setState({ sel: act.current.copyOf });
    act.current = null; live.current = null; snap.current = undefined; finger.current = null;
    setReadout('');
    if (line.current && line.current.from !== getState().chain) line.current = null;
    syncLine();
    redraw();
  }

  function down(e: React.PointerEvent) {
    (document.activeElement as HTMLElement | null)?.blur?.();
    try { canvas.current!.setPointerCapture(e.pointerId); } catch { /* 指標已放開 */ }
    const p = local(e), touch = e.pointerType !== 'mouse';
    pointers.current.set(String(e.pointerId), p);
    if (pointers.current.size === 2) {
      reset();
      const [a, b] = [...pointers.current.values()];
      act.current = { kind: 'pinch', d: dist(a, b), mid: lerp(a, b, 0.5), view: view.current };
      return;
    }
    if (pointers.current.size > 2 || act.current) return;
    const st = getState(), plan = st.project.plan, w = toWorld(view.current, p), tol = tolOf(touch);
    finger.current = touch ? p : null;
    mouse.current = touch ? null : p;

    if (e.button === 1 || e.button === 2) { act.current = { kind: 'pan', last: p, start: p, hit: st.sel, moved: true }; return; }
    if (st.mode === 'move') { act.current = { kind: 'under', world: w, base: plan }; return; }
    if (st.mode === 'box') { act.current = { kind: 'box', from: w, to: w }; return; }
    if (st.mode === 'calib') {
      const q = underOf(tol)?.(w) ?? w;
      act.current = { kind: 'draw', start: p, origin: { ...q, kind: 'under', guides: [] }, draft: null };
      setState({ calib: null });
      return;
    }
    const fn = handleAt(p, touch);
    if (fn) { act.current = { kind: 'handle', fn, start: p, world: w, on: st.sel!, base: plan, moved: false }; return; }
    if (st.tool === 'opening') { act.current = { kind: 'pan', last: p, start: p, hit: null, moved: false }; return; }
    if (st.tool === 'select' || st.tool === 'furniture') {
      const h = hitTest(p, touch), text = labelAt(p, touch);
      // 端點與門窗優先，其次才是文字；已選取的物件上方的文字不擋住拖曳
      if (text && !h.end && h.sel?.type !== 'node' && !(h.sel && st.sel && h.sel.type === st.sel.type && h.sel.id === st.sel.id && h.sel.type !== text.type)) {
        act.current = { kind: 'label', start: p, world: w, hit: text, base: plan, moved: false };
        return;
      }
      if (h.sel && h.sel.type !== 'room') act.current = { kind: 'drag', start: p, world: w, hit: h.sel, end: h.end, base: plan, moved: false };
      else act.current = { kind: 'pan', last: p, start: p, hit: h.sel, moved: false };
      return;
    }
    if (st.tool === 'column') {
      act.current = { kind: 'place' };
      snap.current = snapTo(plan, w, tol);
    } else {
      const origin = snapTo(plan, w, tol);
      act.current = { kind: 'draw', start: p, origin, draft: null };
      snap.current = origin;
    }
    redraw();
  }

  function move(e: React.PointerEvent) {
    const id = String(e.pointerId), p = local(e), touch = e.pointerType !== 'mouse';
    const st = getState(), a = act.current;
    if (!touch) mouse.current = p;
    if (!pointers.current.has(id)) {
      if (line.current && !touch) { track(); return; }
      if (st.tool !== 'select' && st.tool !== 'opening' && st.tool !== 'furniture' && !st.mode && !touch) {
        snap.current = snapTo(st.project.plan, toWorld(view.current, p), tolOf(false));
        redraw();
      }
      return;
    }
    pointers.current.set(id, p);
    if (!a) return;
    if (a.kind === 'pinch') {
      const [q, r] = [...pointers.current.values()];
      if (!r) return;
      const mid = lerp(q, r, 0.5), s = Math.min(2, Math.max(0.004, a.view.s * dist(q, r) / Math.max(1, a.d))), w = toWorld(a.view, a.mid);
      view.current = { s, x: w.x - mid.x / s, y: w.y - mid.y / s };
      redraw();
      return;
    }
    if (finger.current) finger.current = p;
    const w = toWorld(view.current, p), tol = tolOf(touch), set = st.settings;

    if (a.kind === 'pan') {
      if (!a.moved && dist(p, a.start) < SLOP) return;
      a.moved = true;
      const v = view.current;
      view.current = { ...v, x: v.x - (p.x - a.last.x) / v.s, y: v.y - (p.y - a.last.y) / v.s };
      a.last = p;
    } else if (a.kind === 'label') {
      if (!a.moved && dist(p, a.start) < SLOP) return;
      a.moved = true;
      dragLabel(a, w, tol);
    } else if (a.kind === 'under') {
      const u = a.base.underlay!, d = sub(w, a.world);
      live.current = { ...a.base, underlay: { ...u, x: u.x + d.x, y: u.y + d.y } };
    } else if (a.kind === 'box') {
      a.to = w;
    } else if (a.kind === 'place') {
      snap.current = snapTo(st.project.plan, w, tol);
    } else if (a.kind === 'draw') {
      if (!a.draft && dist(p, a.start) < SLOP) return;
      const kind = st.mode === 'calib' ? 'dim' : st.tool as 'wall' | 'beam' | 'dim';
      const from = a.draft?.from ?? { x: a.origin.x, y: a.origin.y };
      if (kind === 'wall') {
        if (!a.draft) line.current = touch ? null : newLine(from);
        if (line.current) {
          a.draft ??= { kind, from, to: from, width: set.wallThickness };
          track();
          return;
        }
      }
      const to: Snap = st.mode === 'calib' ? { ...(underOf(tol)?.(w) ?? w), kind: 'under', guides: [] } : snapTo(st.project.plan, w, tol, from);
      a.draft = { kind, from, to, width: kind === 'beam' ? set.beam.width : set.wallThickness };
      snap.current = to;
      say(from, to, kind === 'wall' && st.mode !== 'calib' ? build(from, to)?.len : undefined);
    } else if (a.kind === 'handle') {
      if (!a.moved && dist(p, a.start) < SLOP) return;
      a.moved = true;
      if (a.fn === 'copy') {
        // 從複製鈕拖出去：複製一份並直接跟著手指走
        const c = duplicate(a.base, a.on, false), f = frameOf(a.base, a.on);
        if (c && f) {
          const hit = { ...a.on, id: c.id };
          act.current = { kind: 'drag', start: a.start, world: a.world, hit, base: c.plan, moved: true, copyOf: a.on, grab: sub(a.world, f.c) };
          setState({ sel: hit });
          drag(act.current as Extract<Act, { kind: 'drag' }>, w, tol);
        }
      } else if (a.fn === 'rotate') {
        const c = frameOf(a.base, a.on)!.c, turn = (q: Pt) => Math.atan2(q.y - c.y, q.x - c.x) * 180 / Math.PI;
        live.current = rotateItem(a.base, a.on, snapTurn(a.base, a.on, turn(w) - turn(a.world), set.angleStep));
        setReadout(`${Number(angleOf(live.current, a.on).toFixed(1))}°`);
      } else if (a.fn === 'resize') {
        live.current = resizeItem(a.base, shapeOf(a.base, set.areaBasis).walls, a.on, sub(w, a.world), tol);
        const f = frameOf(live.current, a.on)!, wide = fmtLen(f.hw * 2, set, true);
        setReadout(a.on.type === 'opening' ? tr('寬 {a}', { a: wide }) : f.can.includes('rotate') ? `${fmtLen(f.hw * 2, set)} × ${fmtLen(f.hd * 2, set, true)}` : tr('直徑 {a}', { a: wide }));
      }
    } else if (a.kind === 'drag') {
      if (!a.moved && dist(p, a.start) < SLOP) return;
      if (!a.moved) {
        a.moved = true;
        if (a.hit.type === 'node' && st.detach && st.sel?.type === 'wall') {
          const old = a.hit.id, r = detachEnd(a.base, st.sel.id, old);
          a.base = r.plan; a.hit = { type: 'node', id: r.nodeId }; a.loose = [old];
        } else if (a.hit.type !== 'node') setState({ sel: a.hit });
      }
      drag(a, w, tol);
    }
    redraw();
  }

  function drag(a: Extract<Act, { kind: 'drag' }>, w: Pt, tol: number) {
    const set = getState().settings, { base, hit } = a, d = sub(w, a.world);
    if (hit.type === 'node') {
      const at = wallsAt(base, hit.id);
      const pos = nodeMap(base);
      // 只接一道牆時，拖動端點沿用畫牆的角度吸附
      const one = at.length === 1 ? pos.get(at[0].a === hit.id ? at[0].b : at[0].a)! : undefined;
      const s = snapTo(base, w, tol, one, new Set([hit.id]));
      snap.current = s;
      live.current = moveNodes(base, new Map([[hit.id, s]]));
      if (one) say(one, s);
    } else if (hit.type === 'wall') {
      const run = straightRun(base, hit.id), pos = nodeMap(base), k = base.walls.find(m => m.id === hit.id)!;
      const u = unit(sub(pos.get(k.b)!, pos.get(k.a)!)), n = { x: -u.y, y: u.x };
      const free = [k.a, k.b].every(id => wallsAt(base, id).length === 1);
      const off = snapOffset(base, run, n, dot(d, n), tol, set.grid);
      const along = free ? snapOffset(base, run, u, dot(d, u), tol, set.grid) : 0; // 沒接任何牆才能沿著自己滑動
      live.current = moveNodes(base, new Map([...run].map(id => {
        const m = pos.get(id)!;
        return [id, { x: m.x + n.x * off + u.x * along, y: m.y + n.y * off + u.y * along }];
      })));
      setReadout(tr('移動 {a}', { a: fmtLen(Math.hypot(off, along), set, true) }));
    } else if (hit.type === 'opening') {
      const o = base.openings.find(m => m.id === hit.id)!, k = wallUnder(base, a.grab ? sub(w, a.grab) : w, tol * 3);
      if (k) live.current = { ...base, openings: base.openings.map(m => (m === o ? { ...o, wall: k.wall.id, t: k.t } : m)) };
    } else if (hit.type === 'column') {
      const c = base.columns.find(m => m.id === hit.id)!, rest = { ...base, columns: base.columns.filter(m => m !== c) };
      const s = snapPoint(rest, { x: c.x + d.x, y: c.y + d.y }, { tol, settings: set });
      snap.current = s;
      live.current = { ...base, columns: base.columns.map(m => (m === c ? { ...c, x: s.x, y: s.y } : m)) };
    } else if (hit.type === 'furniture') {
      const f = base.furniture.find(m => m.id === hit.id)!;
      const at = snapFurniture(base, shapeOf(base, set.areaBasis).walls, { ...f, x: f.x + d.x, y: f.y + d.y }, tol);
      live.current = { ...base, furniture: base.furniture.map(m => (m === f ? { ...f, ...at } : m)) };
      setReadout(tr(itemOf(f.kind)?.name ?? ''));
    } else if (hit.type === 'beam' || hit.type === 'dim') {
      const b = [...base.beams, ...base.dims].find(m => m.id === hit.id)!;
      let next = b;
      if (a.end) {
        const from = a.end === 'p1' ? b.p2 : b.p1, s = snapPoint(base, w, { tol, settings: set, from });
        snap.current = s;
        next = { ...b, [a.end]: { x: s.x, y: s.y } };
        say(from, s);
      } else {
        const s = snapPoint(base, { x: b.p1.x + d.x, y: b.p1.y + d.y }, { tol, settings: set });
        snap.current = s;
        next = { ...b, p1: { x: s.x, y: s.y }, p2: { x: s.x + b.p2.x - b.p1.x, y: s.y + b.p2.y - b.p1.y } };
      }
      live.current = hit.type === 'dim' ? { ...base, dims: base.dims.map(m => (m === b ? next : m)) } : { ...base, beams: base.beams.map(m => (m === b ? next as typeof m : m)) };
    }
  }

  function finishLine(kind: 'wall' | 'beam' | 'dim', from: Pt, to: Snap) {
    const { project: { plan }, settings: set } = getState();
    if (dist(from, to) < 10) return;
    const p1 = { x: from.x, y: from.y }, p2 = { x: to.x, y: to.y }, id = uid();
    if (kind === 'beam') {
      commit({ ...plan, beams: [...plan.beams, { id, p1, p2, ...set.beam }] });
      setState({ sel: { type: 'beam', id } });
    } else if (kind === 'dim') {
      commit({ ...plan, dims: [...plan.dims, { id, p1, p2, off: newDimOffset(p1, p2, shapeOf(plan, set.areaBasis).rooms, view.current.s, linesOf(plan, shapeOf(plan, set.areaBasis), set.lengthBasis, view.current.s, set.showDims)) }] });
      setState({ sel: { type: 'dim', id } });
    } else {
      const d = build(from, to);
      if (!d) return;
      commit(d.plan);
      run.current = d.run;
      // 接到既有的端點或牆身就結束連續畫；否則下一道從這裡接續
      const n = d.plan.nodes.find(m => dist(m, d.p2) <= 1), last = d.id ?? (n && wallsAt(d.plan, n.id).find(k => !plan.walls.some(m => m.id === k.id))?.id);
      setState({ chain: d.joined ? null : d.p2, sel: last ? { type: 'wall', id: last } : null });
    }
  }

  function placeAt(w: Pt, tol: number) {
    const { project: { plan }, settings: set } = getState(), k = wallUnder(plan, w, tol);
    if (!k) { setReadout(tr('請點在牆上放置門窗')); setTimeout(() => setReadout(''), 1600); return; }
    const id = uid();
    commit({ ...plan, openings: [...plan.openings, { id, wall: k.wall.id, t: k.t, kind: 'door', sill: 0, flip: 0, ...set.door }] });
    setState({ sel: { type: 'opening', id }, tool: 'select' });
  }

  function finishBox(a: Pt, b: Pt) {
    const { project: { plan }, under: d, settings: set } = getState();
    if (!d || !plan.underlay) return;
    const segs = segmentsIn(d, plan.underlay, a, b), many = segs.length > 6000;
    const walls = many ? [] : traceWalls(segs);
    if (walls.length) commit(addTraced(plan, walls, set.wallHeight));
    setState({ mode: null, notice: many ? tr('框選的線條太多，請分區框選。') : walls.length ? tr('已轉成 {a} 道牆，請檢查後修正。', { a: walls.length }) : tr('框內找不到成對的平行線（間距 6–40 公分）。') });
  }

  /** 放開功能鈕：沒拖動算點一下 */
  function finishHandle(a: Extract<Act, { kind: 'handle' }>) {
    const { fn, on, base } = a;
    if (a.moved) {
      if (!live.current || (fn !== 'rotate' && fn !== 'resize')) return;
      commit(live.current);
      // 新尺寸沿用到下一個，與在面板輸入時相同
      const c = on.type === 'column' && live.current.columns.find(k => k.id === on.id), b = on.type === 'beam' && live.current.beams.find(k => k.id === on.id);
      if (c) updateSettings({ column: { shape: c.shape, w: c.w, d: c.d, height: c.height } });
      if (b) updateSettings({ beam: { width: b.width, depth: b.depth, bottom: b.bottom } });
      const o = on.type === 'opening' && live.current.openings.find(k => k.id === on.id);
      if (o) updateSettings(o.kind === 'door' ? { door: { width: o.width, height: o.height } } : { window: { width: o.width, height: o.height, sill: o.sill } });
    } else if (fn === 'delete') { commit(removeItem(base, on)); setState({ sel: null }); }
    else if (fn === 'rotate') commit(rotateItem(base, on, 90));
    else if (fn === 'flip') commit({ ...base, openings: base.openings.map(o => (o.id === on.id ? { ...o, flip: (o.flip + 1) % 4 } : o)) });
    else if (fn === 'copy') {
      const c = duplicate(base, on, true);
      if (c) { commit(c.plan); setState({ sel: { ...on, id: c.id } }); } else setState({ notice: tr('這道牆沒有空位可以再放一個。') });
    }
  }

  function up(e: React.PointerEvent) {
    const p = local(e), touch = e.pointerType !== 'mouse';
    if (!pointers.current.delete(String(e.pointerId))) return;
    const a = act.current, st = getState(), plan = st.project.plan;
    if (a?.kind === 'pinch' || a?.kind === 'idle') {
      act.current = pointers.current.size ? { kind: 'idle' } : null;
      return;
    }
    if (!a) return;
    if (a.kind === 'pan' && st.tool === 'opening' && !a.moved && !st.mode && e.button === 0) placeAt(toWorld(view.current, p), tolOf(touch));
    else if (a.kind === 'pan') { if (!a.moved) setState({ sel: a.hit, detach: false }); }
    else if (a.kind === 'place' && snap.current) {
      const id = uid(), { x, y } = snap.current;
      commit({ ...plan, columns: [...plan.columns, { id, x, y, rot: 0, ...st.settings.column }] });
      setState({ sel: { type: 'column', id } });
    } else if (a.kind === 'under') { if (live.current) commit(live.current); }
    else if (a.kind === 'box') finishBox(a.from, a.to);
    else if (a.kind === 'draw' && st.mode === 'calib') {
      if (a.draft?.to && dist(a.draft.from, a.draft.to) > 1) setState({ calib: { from: a.draft.from, to: { x: a.draft.to.x, y: a.draft.to.y } } });
    } else if (a.kind === 'draw') {
      if (a.draft?.to) finishLine(a.draft.kind, a.draft.from, a.draft.to as Snap);
      else if (st.tool === 'wall') {
        if (st.chain) finishLine('wall', st.chain, (line.current && endOf(line.current, p, tolOf(touch))) ?? snapTo(plan, toWorld(view.current, p), tolOf(touch), st.chain));
        else setState({ chain: { x: a.origin.x, y: a.origin.y }, sel: null });
      }
    } else if (a.kind === 'handle') finishHandle(a);
    else if (a.kind === 'label') {
      if (a.moved) { if (live.current) commit(live.current); } else setState({ sel: { type: a.hit.type, id: a.hit.id }, detach: false });
    }
    else if (a.kind === 'drag') {
      a.copyOf = live.current ? undefined : a.copyOf;
      if (!a.moved) setState({ sel: a.hit, detach: false });
      else if (live.current) {
        let next = planarize(live.current);
        if (a.loose) next = dissolve(next, a.loose);
        const s = st.sel;
        commit(next);
        if (s && ((s.type === 'wall' && !next.walls.some(w => w.id === s.id)) || (s.type === 'node' && !next.nodes.some(n => n.id === s.id)))) setState({ sel: null });
        setState({ detach: false });
      }
    }
    reset();
  }

  function cancel(e: React.PointerEvent) {
    pointers.current.delete(String(e.pointerId));
    if (!pointers.current.size) reset();
  }

  const l = line.current, at = mouse.current;
  const w = sel?.type === 'wall' && !readout ? shapeOf(proj.plan, settings.areaBasis).walls.find(k => k.wall.id === sel.id) : undefined;
  const hint = readout || (mode === 'calib' && !calib ? tr('沿底圖上已知長度的線拖曳') : mode === 'box' ? tr('框住要轉成牆的線條') : mode === 'move' ? tr('拖曳移動底圖') : '') || (l ? (at ? tr('點一下決定終點，或輸入長度，按 Tab 換角度，按 Enter 完成') : tr('拖曳或點一下決定終點，也可以輸入長度與角度')) : tool === 'opening' ? tr('點牆放置門窗') : tool === 'wall' && !proj.plan.walls.length ? tr('在畫面上拖曳，拉出第一道牆')
    : w && tool === 'wall' ? tr('剛畫的牆 {a}', { a: fmtLen(wallLength(w, settings.lengthBasis), settings, true) }) : '');
  const set = (k: 'len' | 'deg', v: string) => { if (l) { l[k] = v.replace(/[^\d.-]/g, '').slice(0, 8); track(); } };
  const cell = (k: 'len' | 'deg', label: string, live: string, suffix: ReactNode) => l && (
    <label className={at && l.on === k ? 'field on' : 'field'}>
      <span>{label}</span>
      <span className="box">
        {at ? <output className={l[k] ? 'typed' : undefined}>{l[k] || live}</output>
          : <input inputMode="decimal" enterKeyHint="done" value={l[k]} onChange={e => set(k, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.currentTarget.blur(); enterLine(); } }} />}
        <em>{suffix}</em>
      </span>
    </label>
  );
  const el = canvas.current, end = made.current;
  const basis = { net: tr('淨'), center: tr('牆心'), outer: tr('外緣') }[settings.lengthBasis];
  // 輸入框跟著游標，但不能被下方面板蓋住
  const floor = (document.querySelector('.bottom .sheet') ?? document.querySelector('.bottom .float'))?.getBoundingClientRect().top ?? 0;
  const beside = at && el ? { left: Math.max(8, at.x + 292 > el.clientWidth ? at.x - 292 : at.x + 22), top: Math.min(floor - 82, at.y + 106 > floor ? at.y - 96 : at.y + 24) } : undefined;
  return (
    <>
      <canvas ref={canvas} className="canvas" aria-label={tr('平面圖畫布')} onPointerDown={down} onPointerMove={move} onPointerUp={up}
        onPointerCancel={cancel} onPointerLeave={() => { if (!act.current && !line.current) { snap.current = undefined; redraw(); } }} onContextMenu={e => e.preventDefault()} />
      {hint && <div className="readout" role="status">{hint}</div>}
      {l && !(finger.current && act.current?.kind === 'draw' && act.current.draft) && <div className={at ? 'line' : 'line touch'} style={beside}>
        {cell('len', tr('長度（{a}）', { a: basis }), end ? fmtLen(end.len, settings) : '', tr(UNIT_NAME[settings.lengthUnit]))}
        {cell('deg', tr('角度'), end ? degOf(end.p1, end.p2).toFixed(1) : '', '°')}
        {!at && <button className="chip" disabled={!end} onClick={enterLine}>{tr('畫牆')}</button>}
      </div>}
    </>
  );
}
