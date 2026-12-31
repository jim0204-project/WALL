import { tr } from './core/i18n';
import { newer, parseRelease, type Release } from './core/version';
import { local, onPc } from './local';
import { getState, read, setState, write } from './store';
import { call } from './sync';

export const REPO = 'jim0204-project/WALL';
const LATEST = `https://raw.githubusercontent.com/${REPO}/main/public/version.json`;
const LATER = 'wall:later';

/** ready：網站已是新版，重新載入就好。new：GitHub 有新版，等使用者決定。waiting：已按更新，等部署 */
export interface Update extends Release { kind: 'ready' | 'new' | 'waiting'; at?: number; page?: string }

const release = async (url: string) => {
  try { const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) }); return r.ok ? parseRelease(await r.json()) : null; } catch { return null; }
};

let last = 0;
/** 檢查新版；force 為使用者自己按的，不管之前是否選過「稍後」 */
export async function checkUpdate(force = false): Promise<Update | null> {
  if (!force && Date.now() - last < 10 * 60e3) return getState().update;
  last = Date.now();
  const mine = __VERSION__;
  let found: Update | null = null;
  const site = await release('/version.json');
  if (site && newer(site.version, mine)) found = { ...site, kind: 'ready' };
  else {
    // 自己架設的網站與電腦版由使用者決定何時更新；原作者的網站會自己部署，不必問
    const info = onPc() ? await local('status').then(s => (s.canUpdate ? { ask: true, wanted: null, page: '' } : null), () => null)
      : await call('update').then(r => (r.status === 200 ? r.data : null), () => null);
    const top = info?.ask ? await release(LATEST) : null;
    if (top && newer(top.version, mine)) found = info.wanted ? { ...top, kind: 'waiting', at: info.wanted.at, page: info.page } : { ...top, kind: 'new', page: info.page };
  }
  const later = read<{ version: string; until: number }>(LATER);
  const hide = !force && found && (found.kind === 'waiting' || (later?.version === found.version && later.until > Date.now()));
  setState({ update: found, updateOpen: !!found && !hide });
  return found;
}

export function postpone() {
  const u = getState().update;
  if (u) write(LATER, { version: u.version, until: Date.now() + 24 * 3600e3 });
  setState({ updateOpen: false });
}

const reload = async () => {
  // 先讓離線快取換成新版
  await navigator.serviceWorker?.getRegistration?.().then(r => r?.update()).catch(() => {});
  location.reload();
};

export async function applyUpdate(): Promise<void> {
  const u = getState().update;
  if (!u) return;
  if (u.kind === 'ready') return reload();
  if (onPc()) {
    const { restart } = await local('update', {});
    if (!restart) return reload();
    // 電腦版重新啟動要幾秒，等它回來再載入
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 1000));
      const v = await release('/version.json');
      if (v && newer(v.version, __VERSION__)) return reload();
    }
    throw new Error(tr('已更新，請關掉電腦版視窗再重新開啟。'));
  }
  const r = await call('update', 'POST', { version: u.version });
  if (r.status !== 200) throw new Error(tr('沒有送出，請再試一次。'));
  setState({ update: { ...u, kind: 'waiting', at: Date.now() } });
}

export function startUpdates() {
  const run = () => { if (document.visibilityState === 'visible') checkUpdate(); };
  setTimeout(run, 3000);
  document.addEventListener('visibilitychange', run);
  setInterval(run, 15 * 60e3);
}
