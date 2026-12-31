import { tr } from './core/i18n';
import { onPc, local } from './local';
import { store } from './files';
import { writeDoc } from './core/mirror';
import { exportText, getState, loadProject, markSaved, setState, subscribe } from './store';

/** 圖有變動就自動寫進資料夾：電腦版由本機服務寫，其他瀏覽器用使用者選過的資料夾 */
interface Dir { handle: FileSystemDirectoryHandle; names: Record<string, string>; done: Record<string, number> }
const KEY = '#folder';
let dir: Dir | null = null;
export const canPickFolder = () => 'showDirectoryPicker' in window;

let timer = 0, running = false, again = false;
export async function mirror() {
  const pc = !!getState().saveFolder;
  if (!pc && getState().dir?.state !== 'on' && getState().dir?.state !== 'failed') return;
  if (running) { again = true; return; }
  running = true;
  let failed = '';
  for (const { id } of getState().projects) {
    const p = loadProject(id);
    if (!p || (pc ? getState().saved[id] : dir?.done[id]) === p.updatedAt) continue;
    const doc = { id, name: p.name, updatedAt: p.updatedAt, text: exportText(p) };
    try {
      if (pc) { if (!(await local('file-save', doc)).newer) markSaved([p]); } else if (dir) {
        if (await writeDoc(dir.handle, dir.names, doc) === 'saved') { dir.done[id] = p.updatedAt; markSaved([p]); }
      }
    } catch (e) { failed = (e as Error).message || tr('無法寫入'); break; }
  }
  if (!pc && dir) {
    const now = dir;
    await store('readwrite', s => s.put(now, KEY)).catch(() => {});
    if (getState().dir) setState({ dir: { name: now.handle.name, state: failed ? await granted(now) ? 'failed' : 'ask' : 'on' } });
  } else if (failed !== getState().folderError) setState({ folderError: failed });
  running = false;
  if (again) { again = false; mirror(); }
}

export async function setFolder(folder: string) {
  const s = await local('save-folder', { folder });
  setState({ saveFolder: s.saveFolder, saved: {} });
  await mirror();
}

const mode = { mode: 'readwrite' };
const granted = async (d: Dir) => (await (d.handle as any).queryPermission(mode)) === 'granted';
/** 選資料夾；使用者取消就維持原狀 */
export async function pickFolder() {
  let handle: FileSystemDirectoryHandle;
  try { handle = await (window as any).showDirectoryPicker({ id: 'wall', ...mode }); } catch (e) { if ((e as Error).name === 'AbortError') return; throw e; }
  dir = { handle, names: {}, done: {} };
  watch();
  setState({ dir: { name: handle.name, state: 'on' } });
  await mirror();
}
/** 瀏覽器重開後可能要再同意一次 */
export async function resumeFolder() {
  if (dir && (await (dir.handle as any).requestPermission(mode)) === 'granted') { setState({ dir: { name: dir.handle.name, state: 'on' } }); await mirror(); }
}
export async function dropFolder() {
  dir = null;
  setState({ dir: null });
  await store('readwrite', s => s.delete(KEY)).catch(() => {});
}

let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  let seen: unknown;
  const later = () => { const list = getState().projects; if (list === seen) return; seen = list; clearTimeout(timer); timer = window.setTimeout(mirror, 1200); };
  subscribe(later);
  later();
}
export async function startMirror() {
  if (onPc()) {
    try { setState({ saveFolder: (await local('status')).saveFolder ?? '' }); watch(); return; } catch { /* 不是由電腦版程式提供的頁面 */ }
  }
  if (!canPickFolder()) return;
  dir = await store<Dir | undefined>('readonly', s => s.get(KEY)).catch(() => undefined) ?? null;
  if (dir) setState({ dir: { name: dir.handle.name, state: await granted(dir).catch(() => false) ? 'on' : 'ask' } });
  watch();
}
