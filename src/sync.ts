import { tr } from './core/i18n';
import { emptyPlan } from './core/types';
import { uid } from './core/geometry';
import { applyRemote, changed, dropLocal, getState, K, loadProject, read, setState, write } from './store';

interface Meta { rev: number; dirty: boolean; deleted?: boolean }
interface Remote { id: string; name: string; updatedAt: number; rev: number; deleted: number }
export interface BackupConfig { every: 'off' | 'hour' | 'day' | 'week'; time: string; keep: number }

const ABC = 'abcdefghijklmnopqrstuvwxyz234567';
const makeCode = () => [...crypto.getRandomValues(new Uint8Array(26))].map(b => ABC[b & 31]).join('');
export const cleanCode = (s: string) => s.toLowerCase().replace(/[^a-z2-7]/g, '');
export const showCode = (s: string) => s.match(/.{1,5}/g)!.join('-');

export const getCode = () => read<string>(K.space);
let meta: Record<string, Meta> = read(K.sync) ?? {};
const saveMeta = () => write(K.sync, meta);

export async function call(path: string, method = 'GET', body?: unknown, code = getCode()): Promise<{ status: number; data: any }> {
  const r = await fetch(`/api/${path}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: `Bearer ${code}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    signal: AbortSignal.timeout(20000),
  });
  const data = await r.json().catch(() => null);
  if (data === null) throw new Error('no api');
  return { status: r.status, data };
}

let timer = 0, running = false, again = false;
export function schedule(ms = 1200) { clearTimeout(timer); timer = window.setTimeout(sync, ms); }

changed.add((id, deleted) => {
  const m = meta[id] ?? { rev: 0, dirty: true };
  if (deleted && m.rev === 0) delete meta[id];
  else meta[id] = { ...m, dirty: true, deleted };
  saveMeta();
  schedule();
});

const load = loadProject;

async function pull(r: Remote) {
  const { status, data } = await call(`projects/${r.id}`);
  if (status !== 200) return;
  // 下載期間使用者又改了：留給下一輪當成衝突處理
  if (meta[r.id]?.dirty) { again = true; return; }
  meta[r.id] = { rev: data.rev, dirty: false };
  if (data.deleted) dropLocal(r.id);
  else applyRemote({ id: r.id, name: data.name, updatedAt: data.updatedAt, plan: { ...emptyPlan(), ...JSON.parse(data.data) } });
  saveMeta();
}

async function push(id: string) {
  const m = meta[id];
  if (m.deleted) {
    const { status } = await call(`projects/${id}`, 'DELETE', { baseRev: m.rev });
    // 別台裝置改過：不刪，改抓新版本回來
    if (status === 409) { delete meta[id]; again = true; } else if (status === 200 || status === 404) delete meta[id];
    else throw new Error(`delete ${status}`);
    saveMeta();
    return;
  }
  const p = load(id);
  if (!p) { delete meta[id]; saveMeta(); return; }
  const { status, data } = await call(`projects/${id}`, 'PUT', { name: p.name, updatedAt: p.updatedAt, data: JSON.stringify(p.plan), baseRev: m.rev });
  if (status === 200) {
    meta[id] = { ...meta[id], rev: data.rev, dirty: load(id)?.updatedAt !== p.updatedAt || !!meta[id].deleted };
    if (meta[id].dirty) again = true;
    saveMeta();
  } else if (status === 409) again = true;
  else throw new Error(`put ${status}`);
}

export async function sync(): Promise<void> {
  if (running) { again = true; return; }
  running = true;
  setState({ sync: 'busy' });
  try {
    let code = getCode();
    if (!code) { code = makeCode(); if (!write(K.space, code)) throw new Error('storage'); }
    let list = await call('projects');
    if (list.status === 404) {
      const made = await call('space', 'POST');
      if (made.status !== 200) throw new Error(`space ${made.status}`);
      // 雲端是全新的：以前的同步紀錄都不算數，這台的圖全部重新上傳
      for (const id of Object.keys(meta)) { if (meta[id].deleted) delete meta[id]; else meta[id] = { rev: 0, dirty: true }; }
      list = await call('projects');
    }
    if (list.status !== 200) throw new Error(`list ${list.status}`);
    const remote = list.data.projects as Remote[];
    for (const r of remote) {
      const m = meta[r.id];
      if (m && m.rev >= r.rev) continue;
      if (!m && r.deleted) continue;
      if (m?.dirty && !m.deleted) {
        if (r.deleted) { meta[r.id] = { rev: r.rev, dirty: true }; continue; } // 別台刪了但這台有新修改：保留
        // 兩台都改過：這台的版本另存一份，兩份都留著
        const mine = load(r.id);
        if (mine) {
          const id = uid();
          applyRemote({ ...mine, id, name: tr('{a}（另一版本）', { a: mine.name }) }, true);
          meta[id] = { rev: 0, dirty: true };
        }
        meta[r.id] = { rev: m.rev, dirty: false };
      }
      if (m?.deleted) meta[r.id] = { rev: m.rev, dirty: false };
      await pull(r);
    }
    // 登入同步前就畫好的圖
    for (const p of getState().projects) if (!meta[p.id]) meta[p.id] = { rev: 0, dirty: true };
    saveMeta();
    for (const id of Object.keys(meta)) if (meta[id]?.dirty) await push(id);
    setState({ sync: 'ok' });
  } catch (e) {
    console.warn('sync', e);
    setState({ sync: navigator.onLine === false || e instanceof TypeError ? 'offline' : 'error' });
    again = false;
    schedule(30000);
  } finally {
    running = false;
    if (again) { again = false; schedule(300); }
  }
}

/** 改用另一台裝置的同步碼。這台已有的圖會一起併入 */
export async function joinCode(text: string): Promise<'ok' | 'bad' | 'missing' | 'offline'> {
  const code = cleanCode(text);
  if (code.length !== 26) return 'bad';
  if (code === getCode()) return 'ok';
  try { if ((await call('space', 'GET', undefined, code)).status !== 200) return 'missing'; } catch { return 'offline'; }
  while (running) await new Promise(r => setTimeout(r, 100));
  meta = {};
  write(K.space, code);
  saveMeta();
  await sync();
  return 'ok';
}

export function startSync() {
  sync();
  const wake = () => { if (document.visibilityState === 'visible') schedule(100); };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  setInterval(wake, 30000);
}
