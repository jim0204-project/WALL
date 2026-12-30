import { useState } from 'react';
import { useStore } from './store';
import { applyUpdate, checkUpdate, postpone, REPO, type Update } from './update';

function useApply() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    try { await applyUpdate(); } catch (e) { setError((e as Error).message || '更新失敗，請再試一次。'); }
    setBusy(false);
  };
  return { busy, error, go };
}
const wait = (u: Update) => (u.at && Date.now() - u.at > 3 * 3600e3
  ? '等了超過 3 小時還沒完成。請到 GitHub 的 Actions 查看，或在那裡按「Run workflow」。'
  : '已安排更新，通常 15 到 60 分鐘內完成，完成後會再通知你。這段時間可以照常使用。');

export function UpdateNotice() {
  const u = useStore(s => s.update), open = useStore(s => s.updateOpen), { busy, error, go } = useApply();
  if (!open || !u) return null;
  return <section className="update" role="dialog" aria-label="更新通知">
    <h2>{u.kind === 'waiting' ? `正在準備 ${u.version} 版` : `有新版本 ${u.version}`}</h2>
    {u.kind === 'waiting' ? <p>{wait(u)}</p> : !!u.notes.length && <ul>{u.notes.map(n => <li key={n}>{n}</li>)}</ul>}
    {error && <p className="bad" role="alert">{error}</p>}
    <div>
      <button className="text" disabled={busy} onClick={postpone}>{u.kind === 'waiting' ? '關閉' : '稍後'}</button>
      {u.kind !== 'waiting' && <button className="go" disabled={busy} onClick={go}>{busy ? '更新中' : '更新'}</button>}
    </div>
  </section>;
}

/** 設定頁的版本區 */
export function VersionPanel() {
  const u = useStore(s => s.update), [msg, setMsg] = useState(''), { busy, error, go } = useApply();
  return <>
    <h3>版本</h3>
    <p className="note">目前是 {__VERSION__} 版。{u?.kind === 'waiting' ? wait(u) : u ? `有新版本 ${u.version}。` : ''}</p>
    {(error || msg) && <p className={error ? 'note bad' : 'note'} role="status">{error || msg}</p>}
    <div className="chips">
      {u && u.kind !== 'waiting' ? <button className="chip" aria-pressed="true" disabled={busy} onClick={go}>{busy ? '更新中' : '更新'}</button>
        : <button className="chip" onClick={async () => { setMsg('檢查中'); setMsg(await checkUpdate(true) ? '' : '已經是最新版本。'); }}>檢查更新</button>}
      {u?.page && <a className="chip" href={u.page} target="_blank" rel="noreferrer">到 GitHub 立即更新</a>}
      <a className="chip" href={`https://github.com/${REPO}/commits/main`} target="_blank" rel="noreferrer">更新紀錄</a>
    </div>
  </>;
}
