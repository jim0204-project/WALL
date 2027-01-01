import { LANG_LABEL, LANGS, locale, tr } from './core/i18n';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { LengthUnit, Project, Pt, Settings } from './core/types';
import { angleBetween, deleteWall, dist, nodeMap, otherEnd, setAngle, stretchWall, sub, uid, wallsAt } from './core/geometry';
import { againstWall, CATALOG, GROUPS, itemOf, KINDS, newFurniture, resizeFurniture, stairsOf, type FurnitureKind } from './core/furniture';
import { hasRun, MAX_STEPS, minSteps } from './core/stairs';
import { floorsOf, storey } from './core/floors';
import { areaOf } from './Floors';
import { viewCenter } from './Editor';
import { setFolder } from './folder';
import { local } from './local';
import { AutoBackup, Places } from './AutoBackup';
import { VersionPanel } from './UpdateNotice';
import { removeUnder, safeName, saveFile } from './files';
import { BackupPanel, Snapshots, SyncPanel } from './SyncPanel';
import { wallLength } from './core/shape';
import { editLen, fmtArea, fmtLen, parseLen, UNIT_NAME } from './core/units';
import { outlineOf, shapeOf } from './render';
import {
  commit, deleteProject, exportText, getState, importBackup, importProject, loadProject, markSaved, newProject, openProject, renameProject, setState, updateSettings, useStore,
} from './store';

/** 數字欄位：按完成或離開時套用；看不懂或超出範圍就還原 */
function Field({ label, value, suffix, parse, onSet }: {
  label: string; value: string; suffix: string; parse: (s: string) => number | null; onSet: (v: number) => void;
}) {
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(value); setBad(false); }, [value]);
  const apply = () => {
    if (text === value) return;
    const v = parse(text);
    if (v === null) { setBad(true); setText(value); return; }
    setBad(false);
    onSet(v);
  };
  return (
    <label className={bad ? 'field bad' : 'field'}>
      <span>{label}</span>
      <span className="box">
        <input inputMode="decimal" enterKeyHint="done" value={text} onChange={e => setText(e.target.value)} onFocus={e => e.target.select()}
          onBlur={apply} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); e.stopPropagation(); }} />
        <em>{suffix}</em>
      </span>
    </label>
  );
}

export function LenField({ label, mm, onSet, min = 1, max = 1e6 }: { label: string; mm: number; onSet: (v: number) => void; min?: number; max?: number }) {
  const u = useStore(s => s.settings.lengthUnit);
  return <Field label={label} value={editLen(mm, u)} suffix={tr(UNIT_NAME[u])} onSet={onSet}
    parse={s => { const v = parseLen(s, u); return v !== null && v >= min && v <= max ? v : null; }} />;
}

export function Seg<T extends string | number>({ label, value, options, onSet }: { label: string; value: T; options: [T, string][]; onSet: (v: T) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {options.map(([v, t]) => <button key={v} aria-pressed={v === value} onClick={() => onSet(v)}>{t}</button>)}
      </div>
    </div>
  );
}

const DIRS = ['右', '右下', '下', '左下', '左', '左上', '上', '右上'];
const dirName = (dx: number, dy: number) => tr(DIRS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8]);

export function Inspector({ fixed, setFixed, turn, setTurn }: {
  fixed?: string; setFixed: (id: string) => void; turn?: string; setTurn: (id?: string) => void;
}) {
  const { project: { plan }, settings, sel, detach, tool } = useStore(s => s);
  if (!sel) return null;
  const close = () => setState({ sel: null, detach: false });
  const wrap = (title: string, body: ReactNode, onDelete?: () => void) => (
    <section className="sheet" aria-label={title}>
      <header>
        <h2>{title}</h2>
        {onDelete && <button className="text danger" onClick={() => { onDelete(); close(); }}>{tr('刪除')}</button>}
        <button className="text" onClick={close}>{tr('完成')}</button>
      </header>
      {body}
    </section>
  );
  const shape = shapeOf(plan, settings.areaBasis), pos = nodeMap(plan);

  if (sel.type === 'wall') {
    const s = shape.walls.find(w => w.wall.id === sel.id);
    if (!s) return null;
    const w = s.wall, len = wallLength(s, settings.lengthBasis);
    const patch = (p: Partial<typeof w>) => commit({ ...plan, walls: plan.walls.map(k => (k.id === w.id ? { ...k, ...p } : k)) });
    const flat = Math.abs(s.b.x - s.a.x) >= Math.abs(s.b.y - s.a.y);
    const first = flat ? (s.a.x <= s.b.x ? w.a : w.b) : (s.a.y <= s.b.y ? w.a : w.b);
    const fix = fixed === w.a || fixed === w.b ? fixed : first;
    const joined = [w.a, w.b].some(id => wallsAt(plan, id).length > 1);
    const basis = { net: tr('淨'), center: tr('牆心'), outer: tr('外緣') }[settings.lengthBasis];
    return wrap(tr('牆'), <>
      <div className="grid3">
        <LenField label={tr('長度（{a}）', { a: basis })} mm={len} onSet={v => commit(stretchWall(plan, w.id, fix, v - len))} />
        <LenField label={tr('厚度')} mm={w.thickness} min={10} max={2000} onSet={v => patch({ thickness: v })} />
        <LenField label={tr('高度')} mm={w.height} min={10} max={50000} onSet={v => patch({ height: v })} />
      </div>
      {tool === 'select' && <div className="row">
        <Seg label={tr('改長度時不動的一端')} value={fix} onSet={setFixed}
          options={[[first, flat ? tr('左端') : tr('上端')], [otherEnd(w, first), flat ? tr('右端') : tr('下端')]]} />
        {joined && <button className="chip" aria-pressed={detach} onClick={() => setState({ detach: !detach, tool: 'select' })}>{tr('拆開端點')}</button>}
      </div>}
      {detach && <p className="note">{tr('拖動黃色端點，把這道牆從接點拉開。')}</p>}
    </>, () => commit(deleteWall(plan, w.id)));
  }

  if (sel.type === 'node') {
    const n = pos.get(sel.id);
    if (!n) return null;
    const list = shape.corners.filter(c => c.node === n.id);
    const name = (id: string) => { const o = pos.get(otherEnd(plan.walls.find(w => w.id === id)!, n.id))!; const d = sub(o, n); return tr('{a}側牆', { a: dirName(d.x, d.y) }); };
    return wrap(tr('接點'), list.length ? <>{list.map(c => {
      const t = turn === c.w1 ? c.w1 : c.w2;
      const f = t === c.w1 ? c.w2 : c.w1;
      return (
        <div className="row" key={c.w1 + c.w2}>
          <Field label={tr('夾角')} suffix={tr('度')} value={String(Number(angleBetween(plan, n.id, c.w1, c.w2).toFixed(2)))}
            parse={s => { const v = Number(s); return s.trim() && v >= 1 && v <= 180 ? v : null; }}
            onSet={v => commit(setAngle(plan, n.id, f, t, v))} />
          <Seg label={tr('轉動哪一道')} value={t} onSet={setTurn} options={[[c.w1, name(c.w1)], [c.w2, name(c.w2)]]} />
        </div>
      );
    })}</> : <p className="note">{tr('拖動這個端點可以接到別的牆，或改變牆的長度與方向。')}</p>);
  }

  if (sel.type === 'opening') {
    const o = plan.openings.find(k => k.id === sel.id);
    if (!o) return null;
    const patch = (p: Partial<typeof o>) => {
      const next = { ...o, ...p };
      commit({ ...plan, openings: plan.openings.map(k => (k === o ? next : k)) });
      if (next.kind === 'door') updateSettings({ door: { width: next.width, height: next.height } });
      else updateSettings({ window: { width: next.width, height: next.height, sill: next.sill } });
    };
    return wrap(o.kind === 'door' ? tr('門') : tr('窗'), <>
      <div className="grid3">
        <LenField label={tr('寬')} mm={o.width} max={20000} onSet={v => patch({ width: v })} />
        <LenField label={tr('高')} mm={o.height} max={20000} onSet={v => patch({ height: v })} />
        {o.kind === 'window' && <LenField label={tr('窗台高')} mm={o.sill} min={0} max={20000} onSet={v => patch({ sill: v })} />}
      </div>
      <div className="row">
        <Seg label={tr('種類')} value={o.kind} options={[['door', tr('門')], ['window', tr('窗')]]} onSet={v => patch({ kind: v, ...(v === 'door' ? { sill: 0, ...settings.door } : settings.window) })} />
        {o.kind === 'door' && <button className="chip" onClick={() => patch({ flip: (o.flip + 1) % 4 })}>{tr('換開向')}</button>}
      </div>
    </>, () => commit({ ...plan, openings: plan.openings.filter(k => k !== o) }));
  }

  if (sel.type === 'underlay') return <UnderlayPanel wrap={wrap} />;

  if (sel.type === 'column') {
    const c = plan.columns.find(k => k.id === sel.id);
    if (!c) return null;
    const patch = (p: Partial<typeof c>) => {
      const next = { ...c, ...p };
      commit({ ...plan, columns: plan.columns.map(k => (k === c ? next : k)) });
      updateSettings({ column: { shape: next.shape, w: next.w, d: next.d, height: next.height } });
    };
    const round = c.shape === 'round';
    return wrap(tr('柱'), <>
      <div className="grid3">
        <LenField label={round ? tr('直徑') : tr('寬')} mm={c.w} max={10000} onSet={v => patch(round ? { w: v, d: v } : { w: v })} />
        {!round && <LenField label={tr('深')} mm={c.d} max={10000} onSet={v => patch({ d: v })} />}
        <LenField label={tr('高度')} mm={c.height} max={50000} onSet={v => patch({ height: v })} />
      </div>
      <div className="row">
        <Seg label={tr('斷面')} value={c.shape} options={[['rect', tr('矩形')], ['round', tr('圓形')]]} onSet={v => patch(v === 'round' ? { shape: v, d: c.w } : { shape: v })} />
        {!round && <Field label={tr('旋轉')} suffix={tr('度')} value={String(c.rot)} parse={s => (s.trim() && Math.abs(Number(s)) <= 360 ? Number(s) : null)} onSet={v => patch({ rot: v })} />}
      </div>
    </>, () => commit({ ...plan, columns: plan.columns.filter(k => k !== c) }));
  }

  if (sel.type === 'furniture') {
    const f = plan.furniture.find(k => k.id === sel.id), it = f && itemOf(f.kind);
    if (!f || !it) return null;
    const put = (next: typeof f) => commit({ ...plan, furniture: plan.furniture.map(k => (k === f ? next : k)) });
    const patch = (p: Partial<typeof f>) => put({ ...f, ...p });
    const st = stairsOf(f), high = storey(plan, settings.wallHeight), turns = !it.circle || it.spin, lifted = it.z !== undefined;
    const deg = turns && <Field label={tr('角度')} suffix={tr('度')} value={String(Number(f.rot.toFixed(1)))} parse={s => (s.trim() && Math.abs(Number(s)) <= 360 ? Number(s) : null)} onSet={v => patch({ rot: (v + 360) % 360 })} />;
    const len = (mm: number) => fmtLen(mm, settings);
    return wrap(tr(it.name), <>
      <div className={it.circle && !st ? 'grid2' : 'grid3'}>
        <LenField label={it.circle ? tr('直徑') : it.wLabel ? tr(it.wLabel) : tr('寬')} mm={f.w} min={100} max={10000} onSet={v => put(resizeFurniture(shape.walls, f, it.circle ? { w: v, d: v } : { w: v }))} />
        {!it.circle && <LenField label={tr('深')} mm={f.d} min={30} max={10000} onSet={v => put(resizeFurniture(shape.walls, f, { d: v }))} />}
        <LenField label={it.hLabel ? tr(it.hLabel) : tr('高')} mm={f.h} min={5} max={10000} onSet={v => patch({ h: v })} />
        {st && <Field label={tr('階數')} suffix={tr('階')} value={String(st.n)} onSet={v => patch({ steps: v })}
          parse={s => { const v = Number(s); return Number.isInteger(v) && v >= minSteps(it.stair!) && v <= MAX_STEPS ? v : null; }} />}
        {st && hasRun(it.stair!) && <LenField label={tr('梯寬')} mm={st.run} min={300} max={5000} onSet={v => patch({ run: v })} />}
        {lifted && <LenField label={tr('離地')} mm={f.z ?? it.z!} min={0} max={10000} onSet={v => patch({ z: v })} />}
        {(st || lifted) && deg}
      </div>
      {st && <p className="note">{tr('每階高 {a}、深 {b}', { a: len(st.rise), b: fmtLen(st.going, settings, true) })}{st.rise > 200.5 ? tr('，偏陡，可以增加階數') : st.going < 209.5 ? tr('，踏板偏淺，可以加長樓梯') : ''}</p>}
      <div className="row turn">
      {!(st || lifted) && deg}
      <div className="chips">
        {turns && <button className="chip" onClick={() => patch({ rot: (f.rot + 90) % 360 })}>{tr('轉 90°')}</button>}
        {plan.walls.length > 0 && <button className="chip" onClick={() => { const n = againstWall(shape.walls, f); if (n) put(n); }}>{tr('背靠牆')}</button>}
        {it.handed && <button className="chip" onClick={() => patch({ flip: !f.flip })}>{tr('左右對調')}</button>}
        {it.climb && f.h !== high && <button className="chip" onClick={() => patch({ h: high, steps: undefined })}>{tr('對齊樓高')}</button>}
        {!st && <button className="chip" onClick={() => {
          // 複製品放在右手邊，剛好相鄰
          const r = f.rot * Math.PI / 180, id = uid();
          commit({ ...plan, furniture: [...plan.furniture, { ...f, id, x: f.x + Math.cos(r) * f.w, y: f.y + Math.sin(r) * f.w }] });
          setState({ sel: { type: 'furniture', id } });
        }}>{tr('複製')}</button>}
      </div></div>
    </>, () => commit({ ...plan, furniture: plan.furniture.filter(k => k !== f) }));
  }

  if (sel.type === 'beam') {
    const b = plan.beams.find(k => k.id === sel.id);
    if (!b) return null;
    const patch = (p: Partial<typeof b>) => {
      const next = { ...b, ...p };
      commit({ ...plan, beams: plan.beams.map(k => (k === b ? next : k)) });
      updateSettings({ beam: { width: next.width, depth: next.depth, bottom: next.bottom } });
    };
    return wrap(tr('樑　長 {a}', { a: fmtLen(dist(b.p1, b.p2), settings, true) }), <div className="grid3">
      <LenField label={tr('樑寬')} mm={b.width} max={5000} onSet={v => patch({ width: v })} />
      <LenField label={tr('樑深')} mm={b.depth} max={5000} onSet={v => patch({ depth: v })} />
      <LenField label={tr('樑下淨高')} mm={b.bottom} min={0} max={50000} onSet={v => patch({ bottom: v })} />
    </div>, () => commit({ ...plan, beams: plan.beams.filter(k => k !== b) }));
  }

  if (sel.type === 'dim') {
    const d = plan.dims.find(k => k.id === sel.id);
    return d ? wrap(`${tr('標註')}${tr('　')}${fmtLen(dist(d.p1, d.p2), settings, true)}`, null, () => commit({ ...plan, dims: plan.dims.filter(k => k !== d) })) : null;
  }

  const r = shape.rooms.find(k => k.key === sel.id);
  if (!r) return null;
  const rename = (name: string) => {
    if (name === r.name) return;
    const labels = plan.labels.filter(l => l.id !== r.labelId);
    commit({ ...plan, labels: name || r.pin ? [...labels, { id: uid(), x: r.at.x, y: r.at.y, name, ...(r.pin ? { pin: true } : {}) }] : labels });
  };
  return wrap(`${tr('空間')}${tr('　')}${fmtArea(settings.areaBasis === 'net' ? r.net : r.center, settings).join(tr('　'))}`,
    <NameField key={r.key + r.name} name={r.name} onSet={rename} />);
}

const thumbs = new Map<FurnitureKind, ReactNode>();
/** 縮圖，用到那一類才畫 */
function thumb(kind: FurnitureKind): ReactNode {
  let t = thumbs.get(kind);
  if (!t) {
    const f = { ...newFurniture(kind, { x: 0, y: 0 }), id: kind }, m = Math.max(f.w, f.d) / 2 * 1.06, pts = (ps: Pt[]) => ps.map(q => `${q.x},${q.y}`).join(' '), st = stairsOf(f);
    thumbs.set(kind, (t = <svg viewBox={`${-m} ${-m} ${m * 2} ${m * 2}`} aria-hidden="true">
      {(st?.treads ?? outlineOf(f)).map((ps, i) => <polygon key={i} points={pts(ps)} />)}{st && <polyline points={pts(st.path)} />}</svg>));
  }
  return t;
}

export function FurnitureLibrary() {
  const [group, setGroup] = useState(GROUPS[0]), list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current!.scrollTop = 0; }, [group]);
  const add = (kind: FurnitureKind) => {
    const { project: { plan }, settings } = getState(), at = viewCenter();
    while (plan.furniture.some(k => dist(k, at) < 150)) { at.x += 300; at.y += 300; } // 不要整個疊在前一件上
    let f = newFurniture(kind, at);
    if (itemOf(kind)!.climb) {
      // 樓梯剛好到上一層；直梯的長度跟著階數
      f = { ...f, h: storey(plan, settings.wallHeight) };
      const st = stairsOf(f);
      if (kind === 'stair' && st) f = { ...f, d: (st.n - 1) * 260 };
    }
    commit({ ...plan, furniture: [...plan.furniture, f] });
    setState({ sel: { type: 'furniture', id: f.id }, tool: 'select' });
  };
  return (
    <section className="sheet" aria-label={tr('傢俱庫')}>
      <header><h2>{tr('傢俱庫')}</h2><button className="text" onClick={() => setState({ tool: 'select' })}>{tr('完成')}</button></header>
      <div className="seg two" role="group" aria-label={tr('分類')}>{GROUPS.map(k => <button key={k} aria-pressed={k === group} onClick={() => setGroup(k)}>{tr(`${k}|g`)}</button>)}</div>
      <div className="lib" ref={list}>
        {KINDS.filter(k => CATALOG[k].group === group).map(k => <button key={k} onClick={() => add(k)}>{thumb(k)}<span>{tr(CATALOG[k].name)}</span></button>)}
      </div>
    </section>
  );
}

function UnderlayPanel({ wrap }: { wrap: (t: string, b: ReactNode, d?: () => void) => ReactNode }) {
  const { project: { plan }, under, mode, calib, settings } = useStore(s => s);
  const u = plan.underlay;
  if (!u) return null;
  const patch = (p: Partial<typeof u>) => commit({ ...plan, underlay: { ...u, ...p } });
  const pick = (m: typeof mode) => setState({ mode: mode === m ? null : m, calib: null, notice: '' });
  if (calib) {
    const now = dist(calib.from, calib.to);
    return wrap(tr('校正底圖比例'), <>
      <LenField label={tr('這段線的實際長度')} mm={now} onSet={v => {
        // 以線的起點為中心縮放，起點留在原位
        const k = v / now, c = calib.from;
        commit({ ...plan, underlay: { ...u, scale: u.scale * k, x: c.x + (u.x - c.x) * k, y: c.y + (u.y - c.y) * k } });
        setState({ calib: null, mode: null, notice: tr('底圖比例已校正。') });
      }} />
      <div className="chips"><button className="chip" onClick={() => setState({ calib: null, mode: null })}>{tr('取消校正')}</button></div>
    </>);
  }
  const units: [number, string][] = [[1, tr('公釐')], [10, tr('公分')], [1000, tr('公尺')], [25.4, tr('英吋')]];
  const off = u.off ?? [];
  return wrap(tr('底圖'), under ? <>
    <p className="note">{u.name}{tr('　')}{tr('寬 {a}', { a: fmtLen(under.w * u.scale, settings, true) })}</p>
    <div className="chips">
      <button className="chip" aria-pressed={mode === 'box'} onClick={() => pick('box')}>{tr('框選轉成牆')}</button>
      <button className="chip" aria-pressed={mode === 'calib'} onClick={() => pick('calib')}>{tr('校正比例')}</button>
      <button className="chip" aria-pressed={mode === 'move'} onClick={() => pick('move')}>{tr('移動')}</button>
      <button className="chip" onClick={() => patch({ rot: (u.rot + 90) % 360 })}>{tr('轉 90°')}</button>
      <button className="chip" onClick={() => patch({ hidden: !u.hidden })}>{u.hidden ? tr('顯示') : tr('隱藏')}</button>
    </div>
    {!mode && <Seg label={tr('圖面單位（尺寸不對時更換）')} value={units.find(k => Math.abs(k[0] - u.scale) < 1e-6)?.[0] ?? 0} options={units} onSet={v => patch({ scale: v })} />}
    {!mode && under.layers.length > 1 && <details><summary>{tr('圖層（{a}／{b} 顯示）', { a: under.layers.length - off.length, b: under.layers.length })}</summary>
      <div className="chips layers">{under.layers.map(l => <button key={l} className="chip" aria-pressed={!off.includes(l)} onClick={() => patch({ off: off.includes(l) ? off.filter(k => k !== l) : [...off, l] })}>{l}</button>)}</div></details>}
  </> : <p className="note">{tr('底圖「{a}」只存在匯入它的那台裝置。要在這台看，請重新匯入同一個檔案，位置與比例會自動沿用。', { a: u.name })}</p>, removeUnder);
}

function NameField({ name, onSet }: { name: string; onSet: (s: string) => void }) {
  const [t, setT] = useState(name);
  return <>
    <label className="field"><span>{tr('名稱')}</span><span className="box">
      <input value={t} maxLength={20} placeholder={tr('例如：主臥')} enterKeyHint="done" onChange={e => setT(e.target.value)} onBlur={() => onSet(t.trim())}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); e.stopPropagation(); }} /></span></label>
    <div className="chips">{[tr('客廳'), tr('餐廳'), tr('廚房'), tr('主臥'), tr('次臥'), tr('浴室'), tr('陽台')].map(s => <button key={s} className="chip" onClick={() => onSet(s)}>{s}</button>)}</div>
  </>;
}

export function Page({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="page" role="dialog" aria-label={title}>
      <header><h1>{title}</h1><button className="text" onClick={onClose}>{tr('完成')}</button></header>
      <div className="scroll">{children}</div>
    </div>
  );
}

export function SettingsPage({ onClose }: { onClose: () => void }) {
  const s = useStore(k => k.settings), set = (p: Partial<Settings>) => updateSettings(p);
  const unitChange = (u: LengthUnit) => set({ lengthUnit: u, lengthDecimals: { mm: 0, cm: 1, m: 2, chi: 2 }[u] });
  const onoff: [number, string][] = [[1, tr('顯示')], [0, tr('隱藏')]];
  return (
    <Page title={tr('設定')} onClose={onClose}>
      <Seg label={LANG_LABEL} value={s.lang} onSet={v => set({ lang: v })} options={LANGS} />
      <h3>{tr('單位')}</h3>
      <Seg label={tr('長度')} value={s.lengthUnit} onSet={unitChange} options={[['cm', tr('公分')], ['m', tr('公尺')], ['chi', tr('台尺')], ['mm', tr('公釐')]]} />
      <Seg label={tr('面積')} value={s.areaUnit} onSet={v => set({ areaUnit: v })} options={[['m2', tr('平方公尺')], ['ping', tr('坪')], ['both', tr('並列')]]} />
      <Seg label={tr('長度小數位數')} value={s.lengthDecimals} onSet={v => set({ lengthDecimals: v })} options={[[0, '0'], [1, '1'], [2, '2'], [3, '3']]} />
      <Seg label={tr('面積小數位數')} value={s.areaDecimals} onSet={v => set({ areaDecimals: v })} options={[[0, '0'], [1, '1'], [2, '2'], [3, '3']]} />
      <h3>{tr('量測基準')}</h3>
      <Seg label={tr('牆長')} value={s.lengthBasis} onSet={v => set({ lengthBasis: v })} options={[['net', tr('淨尺寸')], ['center', tr('牆心')], ['outer', tr('外緣')]]} />
      <Seg label={tr('面積')} value={s.areaBasis} onSet={v => set({ areaBasis: v })} options={[['net', tr('淨面積')], ['center', tr('牆心面積')]]} />
      <h3>{tr('新畫的牆')}</h3>
      <div className="grid2">
        <LenField label={tr('厚度')} mm={s.wallThickness} min={10} max={2000} onSet={v => set({ wallThickness: v })} />
        <LenField label={tr('高度')} mm={s.wallHeight} min={10} max={50000} onSet={v => set({ wallHeight: v })} />
      </div>
      <AutoBackup />
      <BackupPanel />
      <h3>{tr('吸附與顯示')}</h3>
      <Seg label={tr('角度吸附')} value={s.angleStep} onSet={v => set({ angleStep: v })} options={[[0, tr('關閉')], [5, '5°'], [15, '15°'], [45, '45°'], [90, '90°']]} />
      <div className="grid2"><LenField label={tr('格線間距')} mm={s.grid} min={1} max={10000} onSet={v => set({ grid: v })} /></div>
      <Seg label={tr('格線')} value={+s.showGrid} onSet={v => set({ showGrid: !!v })} options={onoff} />
      <Seg label={tr('牆長標註')} value={+s.showDims} onSet={v => set({ showDims: !!v })} options={onoff} />
      <Seg label={tr('非直角的角度')} value={+s.showAngles} onSet={v => set({ showAngles: !!v })} options={onoff} />
      <VersionPanel />
    </Page>
  );
}

const asFile = (p: Project) => new File([exportText(p)], `${safeName(p.name)}.wall`, { type: 'application/json' });
/** 存成檔案；手機由系統畫面選位置（iCloud 雲碟、Google 雲端硬碟、我的 iPhone） */
async function saveProjects(ids: string[]) {
  const ps = ids.map(id => (id === getState().project.id ? getState().project : loadProject(id))).filter(p => p !== null), used = new Set<string>();
  const files = ps.map(p => {
    let f = asFile(p);
    for (let n = 2; used.has(f.name); n++) f = new File([f], `${safeName(p.name)} (${n}).wall`, { type: f.type });
    used.add(f.name);
    return f;
  });
  if (files.length && await saveFile(...files)) markSaved(ps);
}
const when = (t: number) => new Date(t).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const OPENED = { opened: '', updated: '檔案比較新，已更新這張圖。', copy: '檔案比 App 裡的舊，已另開一份「檔案版本」，原本的圖沒有動。', new: '' };

/** 電腦版：指定存檔資料夾，並打開裡面的檔案 */
function FolderPanel({ onOpen }: { onOpen: (text: string, file: string) => void }) {
  const { saveFolder, folderError, projects, saved } = useStore(s => s);
  const [folder, setText] = useState(saveFolder ?? ''), [msg, setMsg] = useState(''), [list, setList] = useState<{ file: string; id: string; name: string; updatedAt: number }[]>([]);
  useEffect(() => setText(saveFolder ?? ''), [saveFolder]);
  useEffect(() => { if (saveFolder) local('files').then(r => setList(r.files), () => setList([])); }, [saveFolder, saved]);
  const apply = async () => { try { setMsg(''); await setFolder(folder); } catch (e) { setMsg((e as Error).message || tr('設定失敗。')); } };
  const others = list.filter(f => !projects.some(p => p.id === f.id && p.updatedAt >= f.updatedAt));
  return <>
    <h3>{tr('存檔資料夾')}</h3>
    <label className="field"><span>{tr('平面圖會自動存成檔案，放在這個資料夾')}</span><span className="box">
      <input value={folder} placeholder={tr('例如 D:\\平面圖')} onChange={e => setText(e.target.value)} onKeyDown={e => e.stopPropagation()} />
      <button className="text" disabled={!folder.trim() || folder.trim() === saveFolder} onClick={apply}>{tr('套用')}</button></span></label>
    <Places sub={tr('平面圖')} onPick={setText} />
    {(msg || folderError) && <p className="note bad" role="alert">{msg || tr('存檔失敗：{a}', { a: folderError })}</p>}
    {saveFolder && !folderError && <p className="note">{tr('每張圖一個檔，修改後會自動更新。在 App 裡刪除圖時，資料夾裡的檔案會留著。')}</p>}
    {others.length > 0 && <><p className="note">{tr('資料夾裡的其他檔案')}</p><ul className="list">{others.map(f => <li key={f.file}>
      <button className="open" onClick={async () => { try { onOpen((await local('file-read', { file: f.file })).text, f.file); } catch (e) { setMsg((e as Error).message || tr('這個檔案打不開。')); } }}><b>{f.file.replace(/\.wall$/i, '')}</b><small>{when(f.updatedAt)}</small></button></li>)}</ul></>}
  </>;
}

export function ProjectsPage({ onClose, onImport }: { onClose: () => void; onImport: (f: File) => void }) {
  const { project, projects, settings, saved, saveFolder } = useStore(s => s);
  const [name, setName] = useState(project.name);
  const [ask, setAsk] = useState<string | null>(null);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null), cad = useRef<HTMLInputElement>(null);
  useEffect(() => setName(project.name), [project.id, project.name]);
  const all = floorsOf(project.plan).map(f => f.plan), rooms = all.flatMap(p => shapeOf(p, settings.areaBasis).rooms);
  const total = all.reduce((s, p) => s + areaOf(p, settings), 0);
  const pc = saveFolder !== null, unsaved = projects.filter(p => saved[p.id] !== p.updatedAt);
  const open = (texts: string[], file?: string) => {
    let bad = 0, note = '';
    for (const t of texts) try {
      const raw = JSON.parse(t);
      if (Array.isArray(raw?.projects)) {
        const { added, kept } = importBackup(raw);
        note = tr('從備份加入 {n} 張圖。', { n: added }) + (kept ? tr('{n} 張已經在 App 裡，沒有更動。', { n: kept }) : '');
        continue;
      }
      const r = importProject(t);
      note = tr(OPENED[r]) || note;
      if (file && r === 'new') local('file-adopt', { file, id: getState().project.id }).catch(() => {});
    } catch { bad++; }
    if (note) setState({ notice: note });
    if (bad) setError((texts.length > 1 ? tr('有 {n} 個檔案打不開。', { n: bad }) : tr('這個檔案打不開。')) + tr('請選擇由 W.A.L.L. 存的 .wall 檔或備份檔。'));
    else onClose();
  };
  const status = (p: { id: string; updatedAt: number }) => (saved[p.id] === p.updatedAt ? tr('已存檔') : saved[p.id] ? tr('有修改還沒存檔') : tr('還沒存成檔案'));
  return (
    <Page title={tr('我的平面圖')} onClose={onClose}>
      <div className="chips">
        <button className="chip" aria-pressed="true" onClick={() => { newProject(); onClose(); }}>{tr('新增平面圖')}</button>
        <button className="chip" onClick={() => input.current!.click()}>{tr('開啟檔案')}</button>
        <button className="chip" onClick={() => cad.current!.click()}>{tr('匯入 CAD 或 3D 檔')}</button>
      </div>
      <input ref={cad} type="file" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onImport(f); }} />
      <input ref={input} type="file" multiple hidden onChange={async e => {
        const fs = [...(e.target.files ?? [])];
        e.target.value = '';
        setError('');
        if (fs.length) open(await Promise.all(fs.map(f => f.text())));
      }} />
      {error && <p className="note bad" role="alert">{error}</p>}
      <ul className="list">
        {projects.map(p => (
          <li key={p.id} className={p.id === project.id ? 'now' : undefined}>
            <button className="open" onClick={() => { if (p.id !== project.id) openProject(p.id); onClose(); }}>
              <b>{p.name}</b><small>{[p.id === project.id && tr('編輯中'), when(p.updatedAt), (!pc || saveFolder) && status(p)].filter(Boolean).map((t, i) => <Fragment key={i}>{i > 0 && tr('　')}<span>{t}</span></Fragment>)}</small>
            </button>
            {ask === p.id
              ? <><button className="text danger" onClick={() => { deleteProject(p.id); setAsk(null); }}>{tr('確定刪除')}</button><button className="text" onClick={() => setAsk(null)}>{tr('取消')}</button></>
              : <>{!pc && <button className="text" onClick={() => saveProjects([p.id])}>{tr('存檔')}</button>}<button className="text danger" onClick={() => setAsk(p.id)}>{tr('刪除')}</button></>}
          </li>
        ))}
        {!projects.length && <li className="note">{tr('每個房源可以各開一張平面圖。畫下第一道牆後會自動出現在這裡。')}</li>}
      </ul>
      <label className="field"><span>{tr('編輯中的平面圖名稱')}</span><span className="box">
        <input value={name} maxLength={40} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); e.stopPropagation(); }}
          onBlur={() => { const n = name.trim(); if (n && n !== project.name) renameProject(n); else setName(project.name); }} /></span></label>
      <p className="note">{tr('{n} 個空間，合計 {a}', { n: rooms.length, a: fmtArea(total, settings).join(tr('，')) })}</p>
      {pc ? <FolderPanel onOpen={(t, file) => open([t], file)} /> : <>
        <h3>{tr('存到手機或雲端硬碟')}</h3>
        <p className="note">{tr('按「存檔」後選「儲存到檔案」，就能放到 iCloud 雲碟、Google 雲端硬碟或手機裡。之後按「開啟檔案」隨時打開。平常畫的內容也會自動留在 App 裡。想要自動存檔，到「設定」的「自動備份到資料夾」。')}</p>
        {unsaved.length > 1 && <div className="chips"><button className="chip" onClick={() => saveProjects(unsaved.map(p => p.id))}>{tr('一次存 {n} 張還沒存的圖', { n: unsaved.length })}</button></div>}
      </>}
      <p className="note">{tr('匯入可開 DXF、DWG、SKP、GLB、OBJ、STL、DAE，原檔只留在這台裝置。')}</p>
      <SyncPanel />
      <Snapshots />
    </Page>
  );
}
