import { getLang, setLang, tr } from './core/i18n';
import { useSyncExternalStore } from 'react';
import { defaultSettings, emptyPlan, type Floor, type Plan, type Project, type Pt, type Settings } from './core/types';
import { planarize, uid } from './core/geometry';
import { itemOf } from './core/furniture';
import { goFloor, levelOf, toBase } from './core/floors';
import type { UnderData } from './core/trace';
import type { Update } from './update';

export type Tool = 'select' | 'wall' | 'opening' | 'column' | 'beam' | 'furniture' | 'dim';
export type Selection = { type: 'opening' | 'wall' | 'node' | 'column' | 'beam' | 'furniture' | 'dim' | 'room' | 'underlay'; id: string } | null;
export interface ProjectInfo { id: string; name: string; updatedAt: number }

export interface State {
  project: Project;
  projects: ProjectInfo[];
  past: Plan[];
  future: Plan[];
  settings: Settings;
  tool: Tool;
  sel: Selection;
  /** 連續畫牆的下一個起點 */
  chain: Pt | null;
  /** 拖動所選牆的端點時，從接點拆開 */
  detach: boolean;
  saveError: boolean;
  sync: 'busy' | 'ok' | 'offline' | 'error';
  /** 底圖操作：畫線校正比例、框選轉牆、移動底圖 */
  mode: 'calib' | 'box' | 'move' | null;
  calib: { from: Pt; to: Pt } | null;
  /** 目前專案的底圖線條；null 表示這台裝置沒有 */
  under: UnderData | null;
  /** 畫面下方的一次性訊息 */
  notice: string;
  /** 連結圖庫：'scan' 為掃描畫面，其他為等待確認的同步碼 */
  join: string | null;
  /** 每張圖最後一次存成檔案時的版本（updatedAt） */
  saved: Record<string, number>;
  /** 電腦版的存檔資料夾；null 表示不是電腦版 */
  saveFolder: string | null;
  folderError: string;
  /** 瀏覽器選的自動備份資料夾 */
  dir: { name: string; state: 'on' | 'ask' | 'failed' } | null;
  update: Update | null;
  updateOpen: boolean;
}

export const K = { space: 'wall:space', sync: 'wall:sync', index: 'wall:index', last: 'wall:last', settings: 'wall:settings', saved: 'wall:saved', files: 'wall:files', floor: 'wall:floor', project: (id: string) => `wall:p:${id}` };

export function read<T>(key: string): T | null {
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : null; } catch { return null; }
}
export function write(key: string, v: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; }
}

/** 舊版存檔沒有的欄位補成空的 */
export function loadProject(id: string): Project | null {
  const p = read<Project>(K.project(id));
  return p && { ...p, plan: { ...emptyPlan(), ...p.plan } };
}

/** 換到上次在看的那一層（只記目前開著的圖） */
function onFloor(p: Project): Project {
  const at = read<{ id: string; level: number }>(K.floor);
  return at?.id === p.id ? { ...p, plan: goFloor(p.plan, at.level) } : p;
}
const blank = (name: string): Project => ({ id: uid(), name, updatedAt: Date.now(), plan: emptyPlan() });

function init(): State {
  const saved = read<Partial<Settings>>(K.settings) ?? {};
  const projects = read<ProjectInfo[]>(K.index) ?? [];
  // 第一次打開時跟著裝置的語言；已經在用的人維持中文，之後都以設定為準
  if (!saved.lang) {
    const used = projects.length > 0 || Object.keys(saved).length > 0;
    saved.lang = used || /^zh/i.test(navigator.language) ? 'zh' : 'en';
    if (saved.lang === 'en') saved.areaUnit = 'm2';
    write(K.settings, saved);
  }
  setLang(saved.lang);
  const last = read<string>(K.last) ?? projects[0]?.id;
  const project = onFloor((last && loadProject(last)) || blank(tr('未命名平面圖')));
  return {
    project, projects, past: [], future: [], settings: { ...defaultSettings, ...saved },
    tool: project.plan.walls.length ? 'select' : 'wall', sel: null, chain: null, detach: false, saveError: false, sync: 'busy', mode: null, calib: null, under: null, notice: '', join: null,
    saved: read<Record<string, number>>(K.saved) ?? {}, saveFolder: null, folderError: '', dir: null, update: null, updateOpen: false,
  };
}

let state = init();
const subs = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  subs.forEach(f => f());
}
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useStore = <T>(pick: (s: State) => T): T =>
  useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => pick(state));

/** 本機內容有變（或刪除）時通知同步模組 */
export const changed = new Set<(id: string, deleted?: boolean) => void>();

function save(project: Project, silent = false) {
  const projects = [{ id: project.id, name: project.name, updatedAt: project.updatedAt },
    ...state.projects.filter(p => p.id !== project.id)];
  const ok = write(K.project(project.id), { ...project, plan: toBase(project.plan) }) && write(K.index, projects) && write(K.last, project.id);
  write(K.floor, { id: project.id, level: levelOf(project.plan) });
  setState({ project, projects, saveError: !ok });
  if (!silent) changed.forEach(f => f(project.id));
}

/** 套用雲端版本；background 為真時不動目前開著的圖 */
export function applyRemote(p: Project, background = false) {
  const cur = state.project;
  const blankNow = !cur.plan.walls.length && !state.projects.some(q => q.id === cur.id);
  if (!background && (p.id === cur.id || (blankNow && !state.projects.length))) {
    setState({ ...fresh, tool: p.id === cur.id ? state.tool : 'select' });
    save({ ...p, plan: goFloor(p.plan, p.id === cur.id ? levelOf(cur.plan) : 0) }, true);
    return;
  }
  const projects = [...state.projects.filter(q => q.id !== p.id), { id: p.id, name: p.name, updatedAt: p.updatedAt }].sort((a, b) => b.updatedAt - a.updatedAt);
  const ok = write(K.project(p.id), p) && write(K.index, projects);
  setState({ projects, saveError: !ok });
}

/** 切換樓層：只是換一層看，不算修改 */
export function showFloor(level: number) {
  const { project, under } = state, plan = goFloor(project.plan, level);
  if (plan === project.plan) return;
  write(K.floor, { id: project.id, level });
  setState({ project: { ...project, plan }, sel: null, chain: null, detach: false, mode: null, calib: null, under: plan.underlay?.name === project.plan.underlay?.name ? under : null });
}

export function commit(plan: Plan) {
  if (plan === state.project.plan) return;
  setState({ past: [...state.past.slice(-99), state.project.plan], future: [] });
  save({ ...state.project, plan, updatedAt: Date.now() });
}
export function undo() {
  const prev = state.past.at(-1);
  if (!prev) return;
  setState({ past: state.past.slice(0, -1), future: [state.project.plan, ...state.future], sel: null, chain: null });
  save({ ...state.project, plan: prev, updatedAt: Date.now() });
}
export function redo() {
  const next = state.future[0];
  if (!next) return;
  setState({ past: [...state.past, state.project.plan], future: state.future.slice(1), sel: null, chain: null });
  save({ ...state.project, plan: next, updatedAt: Date.now() });
}

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  if (settings.lang !== getLang()) {
    // 還沒畫東西的新圖，名稱跟著換語言
    const before = tr('未命名平面圖'), { project, projects } = state;
    setLang(settings.lang);
    if (project.name === before && !projects.some(p => p.id === project.id)) state = { ...state, project: { ...project, name: tr('未命名平面圖') } };
  }
  setState({ settings, saveError: !write(K.settings, settings) });
}

const fresh = { past: [], future: [], sel: null, chain: null, detach: false, mode: null, calib: null };
export function newProject() {
  setState({ ...fresh, tool: 'wall' });
  save(blank(tr('平面圖 {a}', { a: state.projects.length + 1 })));
}
export function openProject(id: string) {
  const project = loadProject(id);
  if (!project) return;
  setState({ ...fresh, project, tool: 'select' });
  write(K.last, id);
}
export const renameProject = (name: string) => save({ ...state.project, name, updatedAt: Date.now() });
export function deleteProject(id: string) {
  dropLocal(id);
  changed.forEach(f => f(id, true));
}
export function dropLocal(id: string) {
  const projects = state.projects.filter(p => p.id !== id);
  try { localStorage.removeItem(K.project(id)); } catch { /* 無法存取儲存空間 */ }
  write(K.index, projects);
  setState({ projects });
  if (id !== state.project.id) return;
  if (projects[0]) openProject(projects[0].id);
  else newProject();
}

export function markSaved(ps: Project[]) {
  const saved = { ...state.saved, ...Object.fromEntries(ps.map(p => [p.id, p.updatedAt])) };
  write(K.saved, saved);
  setState({ saved });
}

/** 讀入整份備份：只補上 App 裡沒有的圖，已經有的不動 */
export function importBackup(raw: any): { added: number; kept: number } {
  let added = 0, kept = 0;
  const alias = read<Record<string, string>>(K.files) ?? {};
  for (const p of raw.projects) {
    if (typeof p?.data !== 'string') continue;
    if (loadProject(p.id) || (alias[p.id] && loadProject(alias[p.id]))) { kept++; continue; }
    importProject(JSON.stringify({ format: 'wall', id: p.id, name: p.name, updatedAt: p.updatedAt, plan: JSON.parse(p.data) }));
    added++;
  }
  return { added, kept };
}

/** 讀入 .wall 檔：逐項檢查，壞掉的項目捨棄 */
export function importProject(text: string): 'opened' | 'updated' | 'copy' | 'new' {
  const raw = JSON.parse(text);
  if (raw?.format !== 'wall' || !raw.plan) throw new Error(tr('不是 W.A.L.L. 專案檔'));
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const num = (...v: unknown[]) => v.every(n => typeof n === 'number' && Number.isFinite(n));
  const pt = (p: any) => p && num(p.x, p.y);
  const loose = (o: any) => { const k = { ...o }; for (const n of ['dim', 'off', 'z', 'steps', 'run']) if (!num(k[n])) delete k[n]; if (!pt(k.tag)) delete k.tag; return k; };
  const clean = (r: any): Plan => {
    const nodes = list(r.nodes).filter(n => typeof n?.id === 'string' && pt(n));
    const ids = new Set(nodes.map(n => n.id));
    return planarize({
      nodes,
      walls: list(r.walls).filter(w => ids.has(w?.a) && ids.has(w?.b) && num(w.thickness, w.height)).map(loose),
      columns: list(r.columns).filter(c => pt(c) && num(c.w, c.d, c.rot, c.height)).map(loose),
      beams: list(r.beams).filter(b => pt(b?.p1) && pt(b?.p2) && num(b.width, b.depth, b.bottom)).map(loose),
      dims: list(r.dims).filter(d => pt(d?.p1) && pt(d?.p2)).map(loose),
      underlay: pt(r.underlay) && num(r.underlay.scale, r.underlay.rot, r.underlay.opacity) ? r.underlay : undefined,
      openings: list(r.openings).filter(o => typeof o?.wall === 'string' && (o.kind === 'door' || o.kind === 'window') && num(o.t, o.width, o.height, o.sill, o.flip)),
      furniture: list(r.furniture).filter(f => typeof f?.id === 'string' && itemOf(String(f.kind)) && pt(f) && num(f.w, f.d, f.h, f.rot) && Math.min(f.w, f.d, f.h) > 0).map(loose),
      labels: list(r.labels).filter(l => pt(l) && typeof l.name === 'string'),
      floorName: typeof r.floorName === 'string' ? r.floorName : undefined,
    });
  };
  // 樓層必須從 1 樓往上、往下連續，中間斷掉之後的捨棄
  const extra = new Map<number, any>(list(raw.plan.floors).filter(f => Number.isInteger(f?.level) && f.level && f.plan).map(f => [f.level, f.plan]));
  const floors = [-1, 1].flatMap(k => { const out = []; for (let l = k; extra.has(l); l += k) out.push({ level: l, plan: clean(extra.get(l)) }); return out; }).sort((a, b) => a.level - b.level);
  const plan: Plan = { ...clean(raw.plan), north: num(raw.plan.north) ? raw.plan.north : undefined, ...(floors.length ? { floors } : {}) };
  // 同一張圖已經在 App 裡：內容一樣就直接打開；檔案較新就更新；檔案較舊則另開一份，不蓋掉現在的
  const name = String(raw.name || tr('匯入的平面圖')), alias = read<Record<string, string>>(K.files) ?? {}, fileId = typeof raw.id === 'string' ? raw.id : '';
  const mine = fileId ? loadProject(fileId) ?? (alias[fileId] ? loadProject(alias[fileId]) : null) : null;
  if (mine) {
    openProject(mine.id);
    const flat = (q: Plan): unknown[] => Object.entries(q).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => (k === 'floors' ? [k, (v as Floor[]).map(f => [f.level, flat(f.plan)])] : [k, v]));
    const text = (q: Plan) => JSON.stringify(flat(q));
    if (text(mine.plan) === text(plan)) return 'opened';
    if (num(raw.updatedAt) && raw.updatedAt > mine.updatedAt) {
      setState({ past: [mine.plan] });
      save({ ...mine, name, plan, updatedAt: Math.min(raw.updatedAt, Date.now()) });
      return 'updated';
    }
  }
  const id = uid();
  setState({ ...fresh, tool: 'select' });
  save({ id, name: mine ? tr('{a}（檔案版本）', { a: name }) : name, updatedAt: Date.now(), plan });
  if (fileId && !mine) write(K.files, { ...alias, [fileId]: id });
  return mine ? 'copy' : 'new';
}
export const exportText = (p: Project) => JSON.stringify({ format: 'wall', version: 1, id: p.id, name: p.name, updatedAt: p.updatedAt, plan: toBase(p.plan) }, null, 1);
