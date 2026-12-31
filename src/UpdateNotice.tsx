import { getLang, tr } from './core/i18n';
import { useState } from 'react';
import { useStore } from './store';
import { applyUpdate, checkUpdate, postpone, REPO, type Update } from './update';

function useApply() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    try { await applyUpdate(); } catch (e) { setError((e as Error).message || tr('更新失敗，請再試一次。')); }
    setBusy(false);
  };
  return { busy, error, go };
}
const wait = (u: Update) => (u.at && Date.now() - u.at > 3 * 3600e3
  ? tr('等了超過 3 小時還沒完成。請到 GitHub 的 Actions 查看，或在那裡按「Run workflow」。')
  : tr('已安排更新，通常 15 到 60 分鐘內完成，完成後會再通知你。這段時間可以照常使用。'));

export function UpdateNotice() {
  const u = useStore(s => s.update), open = useStore(s => s.updateOpen), { busy, error, go } = useApply();
  if (!open || !u) return null;
  const notes = getLang() === 'en' && u.en.length ? u.en : u.notes;
  return <section className="update" role="dialog" aria-label={tr('更新通知')}>
    <h2>{u.kind === 'waiting' ? tr('正在準備 {a} 版', { a: u.version }) : tr('有新版本 {a}', { a: u.version })}</h2>
    {u.kind === 'waiting' ? <p>{wait(u)}</p> : !!notes.length && <ul>{notes.map(n => <li key={n}>{n}</li>)}</ul>}
    {error && <p className="bad" role="alert">{error}</p>}
    <div>
      <button className="text" disabled={busy} onClick={postpone}>{u.kind === 'waiting' ? tr('關閉|close') : tr('稍後')}</button>
      {u.kind !== 'waiting' && <button className="go" disabled={busy} onClick={go}>{busy ? tr('更新中') : tr('更新')}</button>}
    </div>
  </section>;
}

/** 設定頁的版本區 */
export function VersionPanel() {
  const u = useStore(s => s.update), [msg, setMsg] = useState(''), { busy, error, go } = useApply();
  return <>
    <h3>{tr('版本')}</h3>
    <p className="note">{tr('目前是 {v} 版。', { v: __VERSION__ })}{u?.kind === 'waiting' ? wait(u) : u ? tr('有新版本 {v}。', { v: u.version }) : ''}</p>
    {(error || msg) && <p className={error ? 'note bad' : 'note'} role="status">{error || msg}</p>}
    <div className="chips">
      {u && u.kind !== 'waiting' ? <button className="chip" aria-pressed="true" disabled={busy} onClick={go}>{busy ? tr('更新中') : tr('更新')}</button>
        : <button className="chip" onClick={async () => { setMsg(tr('檢查中')); setMsg(await checkUpdate(true) ? '' : tr('已經是最新版本。')); }}>{tr('檢查更新')}</button>}
      {u?.page && <a className="chip" href={u.page} target="_blank" rel="noreferrer">{tr('到 GitHub 立即更新')}</a>}
      <a className="chip" href={`https://github.com/${REPO}/commits/main`} target="_blank" rel="noreferrer">{tr('更新紀錄')}</a>
    </div>
  </>;
}
