import type { UnderData } from './core/trace';
import { commit, getState, setState } from './store';

/** 手機走系統的分享／儲存畫面，電腦直接下載 */
export async function saveFile(file: File) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_');

// 底圖線條可能很大，存在 IndexedDB，只留在這台裝置
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('wall', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('under');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function store<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const t = db.transaction('under', mode), r = f(t.objectStore('under'));
      t.oncomplete = () => ok(r.result as T);
      t.onerror = t.onabort = () => no(t.error);
    });
  } finally { db.close(); }
}
const keyOf = (project: string, name: string) => `${project}/${name}`;

export async function loadUnder() {
  const { id, plan: { underlay } } = getState().project;
  const data = underlay ? await store<UnderData | undefined>('readonly', s => s.get(keyOf(id, underlay.name))).catch(() => undefined) : undefined;
  const now = getState().project;
  if (now.id === id && now.plan.underlay?.name === underlay?.name) setState({ under: data ?? null });
}

export async function placeUnder(name: string, data: UnderData, scale: number) {
  const { project: { id, plan } } = getState();
  await store('readwrite', s => s.put(data, keyOf(id, name))).catch(() => { /* 存不進去時，這次開啟期間仍可用 */ });
  // 重新匯入同名檔案時沿用原本的位置與比例
  const underlay = plan.underlay?.name === name ? { ...plan.underlay, hidden: false } : { name, x: 0, y: 0, scale, rot: 0, opacity: 0.7 };
  commit({ ...plan, underlay });
  setState({ under: data, tool: 'select', chain: null, mode: null, sel: { type: 'underlay', id: 'underlay' } });
}
export function removeUnder() {
  const { project: { id, plan } } = getState();
  if (!plan.underlay) return;
  store('readwrite', s => s.delete(keyOf(id, plan.underlay!.name))).catch(() => {});
  commit({ ...plan, underlay: undefined });
  setState({ under: null, sel: null, mode: null });
}
