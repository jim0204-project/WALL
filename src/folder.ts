import { onPc, local } from './local';
import { exportText, getState, loadProject, markSaved, setState, subscribe } from './store';

/** 電腦版：平面圖有變動就自動寫進存檔資料夾（包含從手機同步過來的） */
let timer = 0, running = false, again = false;
export async function mirror() {
  if (!getState().saveFolder) return;
  if (running) { again = true; return; }
  running = true;
  let failed = '';
  for (const { id } of getState().projects) {
    const p = loadProject(id);
    if (!p || getState().saved[id] === p.updatedAt) continue;
    try {
      const r = await local('file-save', { id, name: p.name, updatedAt: p.updatedAt, text: exportText(p) });
      if (!r.newer) markSaved([p]);
    } catch (e) { failed = (e as Error).message || '無法寫入'; break; }
  }
  running = false;
  if (failed !== getState().folderError) setState({ folderError: failed });
  if (again) { again = false; mirror(); }
}

export async function setFolder(folder: string) {
  const s = await local('save-folder', { folder });
  setState({ saveFolder: s.saveFolder, saved: {} });
  await mirror();
}

export function startMirror() {
  if (!onPc()) return;
  local('status').then(s => {
    setState({ saveFolder: s.saveFolder ?? '' });
    let seen: unknown;
    const later = () => { const list = getState().projects; if (list === seen) return; seen = list; clearTimeout(timer); timer = window.setTimeout(mirror, 1200); };
    subscribe(later);
    later();
  }).catch(() => { /* 不是由電腦版程式提供的頁面 */ });
}
