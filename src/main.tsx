import { tr } from './core/i18n';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor } from './Editor';
import { FurnitureLibrary, Inspector, ProjectsPage, SettingsPage } from './Panels';
import { FloorPanel } from './Floors';
import { floorName, floorsOf, levelOf } from './core/floors';
import type { Plan } from './core/types';
import { deleteWall } from './core/geometry';
import { removeItem } from './core/handles';
import { importError, importFile } from './importer';
import { placeUnder } from './files';
import { startSync } from './sync';
import { startMirror } from './folder';
import { startUpdates } from './update';
import { UpdateNotice } from './UpdateNotice';
import { codeFrom } from './core/link';
import { JoinPage } from './JoinPage';
import type { Built } from './model';
import { commit, getState, redo, setState, undo, useStore, type Tool } from './store';
import './styles.css';

const Viewer3D = lazy(() => import('./Viewer3D'));

const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const TOOLS: [Tool, string, string, ReactNode][] = [
  ['select', '選取', 'v', <I><path d="M5 3l14 8-6 2-3 6z" /></I>],
  ['wall', '牆', 'w', <I><path d="M4 20V4h16M9 20V9h11M4 20h5M20 4v5" /></I>],
  ['opening', '門窗', 'o', <I><path d="M3 20h4M17 20h4M7 20V5h0a13 13 0 0110 15" /></I>],
  ['column', '柱', 'c', <I><rect x="6" y="6" width="12" height="12" /><path d="M6 6l12 12M18 6L6 18" /></I>],
  ['beam', '樑', 'b', <I><path d="M3 9h18M3 15h18" strokeDasharray="4 3" /></I>],
  ['furniture', '傢俱', 'f', <I><path d="M6 11V7a2 2 0 012-2h8a2 2 0 012 2v4M3 12a2 2 0 014 0v2h10v-2a2 2 0 014 0v6H3zM5 18v2M19 18v2" /></I>],
  ['dim', '標註|tool', 'd', <I><path d="M3 7v10M21 7v10M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3" /></I>],
];

function removeSelected() {
  const { sel, project: { plan } } = getState();
  if (!sel) return;
  if (sel.type === 'wall') commit(deleteWall(plan, sel.id));
  else {
    const next = removeItem(plan, sel);
    if (next === plan) return;
    commit(next);
  }
  setState({ sel: null });
}

const sameShape = (a: Plan, b: Plan) => a === b || ([...new Set([...Object.keys(a), ...Object.keys(b)])] as (keyof Plan)[]).every(k => k === 'north' || a[k] === b[k]);

function App() {
  const { project, tool, chain, past, future, saveError, notice, join } = useStore(s => s);
  const [page, setPage] = useState<'projects' | 'settings' | '3d' | null>(null);
  const [fitKey, setFit] = useState(0);
  const [fixed, setFixed] = useState<string>();
  const [turn, setTurn] = useState<string>();
  const [floors, setFloors] = useState(false);
  const sel = useStore(s => s.sel);
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState<{ built: Built; name: string } | null>(null);
  // 只改了北方方位時沿用同一個模型，3D 視角才不會被重設
  const shown = useRef(project.plan);
  if (!sameShape(shown.current, project.plan)) shown.current = project.plan;
  const solid = shown.current;
  const buildPlanModel = useCallback(async () => (await import('./model')).buildPlan(solid), [solid]);
  const [planModel, setPlanModel] = useState<Built | null>(null);
  const getPlan = useCallback(() => planModel!, [planModel]), getModel = useCallback(() => model!.built, [model]);
  useEffect(() => {
    if (page !== '3d') return;
    let on = true;
    buildPlanModel().then(b => { if (on) setPlanModel(b); }, () => { setPage(null); setState({ notice: tr('3D 程式下載失敗，請連上網路後再試。') }); });
    return () => { on = false; setPlanModel(null); };
  }, [page, buildPlanModel]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setState({ notice: '' }), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  const onImport = async (f: File) => {
    setPage(null);
    setBusy(true);
    await new Promise(r => setTimeout(r, 50)); // 先讓「正在讀取」畫出來
    try {
      const r = await importFile(f);
      if (r.kind === 'plan') { await placeUnder(f.name, r.data, r.scale); setState({ notice: r.note ?? '' }); }
      else setModel({ built: await (await import('./model')).buildModel(r.ext, r.bytes), name: f.name });
    } catch (e) { console.warn(e); setState({ notice: importError(e, f.name) }); }
    setBusy(false);
  };
  const pick = (t: Tool) => { setFloors(false); setState({ mode: null, calib: null, tool: t, sel: null, chain: null, detach: false }); };
  useEffect(() => { setTurn(undefined); if (sel) setFloors(false); }, [sel?.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (page || model || join || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
      else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if (k === 'escape') setState({ sel: null, chain: null, detach: false });
      else if (k === 'delete' || k === 'backspace') removeSelected();
      else { const t = TOOLS.find(m => m[2] === k); if (t) pick(t[0]); }
    };
    // iPhone 鍵盤會蓋住底部面板，依可視範圍把面板往上推
    const vv = window.visualViewport;
    const kb = () => vv && document.documentElement.style.setProperty('--kb', `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
    window.addEventListener('keydown', key);
    vv?.addEventListener('resize', kb);
    vv?.addEventListener('scroll', kb);
    return () => { window.removeEventListener('keydown', key); vv?.removeEventListener('resize', kb); vv?.removeEventListener('scroll', kb); };
  }, [page, model, join]);

  const level = levelOf(project.plan), here = floorName(level, project.plan.floorName);
  const empty = floorsOf(project.plan).every(({ plan: p }) => !p.walls.length && !p.columns.length && !p.beams.length && !p.furniture.length);
  const activeTurn = turn && sel?.type === 'node' ? turn : undefined;
  return (
    <>
      <Editor fixed={fixed} turn={activeTurn} fitKey={fitKey} covered={!!(page || model || join)} />
      <div className="topbar">
        <button className="btn name" aria-label={tr('{a}，切換平面圖', { a: project.name })} onClick={() => setPage('projects')}><span>{project.name}</span><svg viewBox="0 0 12 8" width="12" height="8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1.5 1.5L6 6l4.5-4.5" /></svg></button>
        <span className="grow" />
        <button className="btn icon" aria-label={tr('復原')} disabled={!past.length} onClick={undo}><I><path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" /></I></button>
        <button className="btn icon" aria-label={tr('重做')} disabled={!future.length} onClick={redo}><I><path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" /></I></button>
        <button className="btn primary" disabled={empty} onClick={() => setPage('3d')}>3D</button>
        <button className="btn icon" aria-label={tr('設定')} onClick={() => setPage('settings')}><I><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></I></button>
      </div>
      {saveError && <p className="warn" role="alert">{tr('存檔失敗：瀏覽器的儲存空間不能用或已滿，請先輸出專案檔。')}</p>}
      {(notice || busy) && <p className="toast" role="status">{busy ? tr('正在讀取檔案') : notice}</p>}
      <div className="bottom">
        <div className="float">
          <button className="btn floor" aria-label={tr('樓層：{a}', { a: here })} aria-expanded={floors} onClick={() => { setFloors(!floors); setState({ tool: 'select', sel: null, chain: null, mode: null, calib: null, detach: false }); }}><I><path d="M3 8l9-5 9 5-9 5zM3 12.5l9 5 9-5M3 17l9 5 9-5" /></I><span>{here}</span></button>
          {chain && tool === 'wall' && <button className="btn" onClick={() => setState({ chain: null })}>{tr('結束連續畫')}</button>}
          {project.plan.underlay && sel?.type !== 'underlay' && <button className="btn" onClick={() => setState({ tool: 'select', chain: null, sel: { type: 'underlay', id: 'underlay' } })}>{tr('底圖')}</button>}
          <span className="grow" />
          <button className="btn icon" aria-label={tr('顯示全圖')} onClick={() => setFit(k => k + 1)}><I><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></I></button>
        </div>
        <Inspector fixed={fixed} setFixed={setFixed} turn={turn} setTurn={setTurn} />
        {tool === 'furniture' && !sel && <FurnitureLibrary />}
        {floors && !sel && tool === 'select' && <FloorPanel onClose={() => setFloors(false)} />}
        <nav className="tools" aria-label={tr('工具')}>
          {TOOLS.map(([t, label, k, icon]) => <button key={t} aria-pressed={tool === t} title={tr('{a}（{k}）', { a: tr(label), k: k.toUpperCase() })} onClick={() => pick(t)}>{icon}<span>{tr(label)}</span></button>)}
        </nav>
      </div>
      {page === 'projects' && <ProjectsPage onClose={() => setPage(null)} onImport={onImport} />}
      {page === 'settings' && <SettingsPage onClose={() => setPage(null)} />}
      {!page && !model && !join && <UpdateNotice />}
      {join && <JoinPage />}
      {page === '3d' && <Suspense fallback={<div className="viewer"><p className="readout">{tr('正在產生 3D 模型')}</p></div>}>
        {planModel && <Viewer3D build={getPlan} name={project.name} north={project.plan.north ?? 0} onNorth={n => { const p = getState().project.plan; if ((p.north ?? 0) !== n) commit({ ...p, north: n }); }} onClose={() => setPage(null)} />}</Suspense>}
      {model && <Suspense fallback={<div className="viewer" />}>
        <Viewer3D build={getModel} name={model.name} onClose={() => setModel(null)}
          onSlice={async d => { await placeUnder(tr('{a}（剖面）', { a: model.name }), d, 1); setModel(null); }} /></Suspense>}
    </>
  );
}

// 用手機相機掃 QR Code 打開的連結：先問過才連上，並立刻從網址移除同步碼
const openLink = () => {
  if (!location.hash.startsWith('#sync=')) return;
  setState({ join: codeFrom(location.hash) });
  history.replaceState(null, '', location.pathname);
};
openLink();
window.addEventListener('hashchange', openLink);

startSync();
startMirror();
startUpdates();
if (location.protocol === 'https:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(<App />);
