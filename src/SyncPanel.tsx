import { useEffect, useState } from 'react';
import { encode } from 'uqr';
import { linkFor } from './core/link';
import { call, getCode, joinCode, showCode, sync, type BackupConfig } from './sync';
import { setState, useStore } from './store';
import { emptyPlan } from './core/types';
import { uid } from './core/geometry';
import { applyRemote, changed } from './store';

/** 電腦版的 localhost 手機連不到，QR Code 要放雲端網址；查不到就只放同步碼 */
const onPc = () => ['localhost', '127.0.0.1'].includes(location.hostname);
function QrCode({ code }: { code: string }) {
  const [text, setText] = useState(onPc() ? '' : linkFor(location.origin, code));
  useEffect(() => { if (onPc()) local('status').then(s => setText(s.url ? linkFor(s.url, code) : code), () => setText(code)); }, [code]);
  if (!text) return null;
  const q = encode(text, { ecc: 'M', border: 3 });
  return <svg className="qr" viewBox={`0 0 ${q.size} ${q.size}`} role="img" aria-label="同步碼的 QR Code" shapeRendering="crispEdges">
    <rect width={q.size} height={q.size} fill="#fff" />
    <path fill="#000" d={q.data.flatMap((r, y) => r.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')} /></svg>;
}

/** 電腦版換了圖庫後，定時備份也要跟著換 */
export async function relinkBackup() {
  if (!onPc()) return;
  try { const s = await local('status'); if (s.linked) await local('folder', { folder: s.folder, code: getCode() }); } catch { /* 開發伺服器沒有備份功能 */ }
}

export function SyncPanel() {
  const state = useStore(s => s.sync);
  const [show, setShow] = useState(false), [text, setText] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const code = getCode();
  const label = { busy: '同步中', ok: '已同步到雲端', offline: '離線中，圖已存在這台裝置，連線後會自動同步', error: '雲端同步失敗，會自動重試；圖仍存在這台裝置' }[state];
  const join = async () => {
    setBusy(true);
    const r = await joinCode(text);
    setBusy(false);
    setMsg({ ok: '已連上，兩台裝置的圖會自動同步。', bad: '同步碼應為 26 個字母與數字，請再檢查。', missing: '找不到這組同步碼，請確認沒有打錯。', offline: '現在連不上雲端，請稍後再試。' }[r]);
    if (r === 'ok') { setText(''); relinkBackup(); }
  };
  return <>
    <h3>雲端同步</h3>
    <div className="between"><p className={state === 'error' ? 'note bad' : 'note'} role="status">{label}</p>
      <button className="text" onClick={() => sync()}>立即同步</button></div>
    {code && (show
      ? <><QrCode code={code} /><p className="code">{showCode(code)}</p>
        <p className="note">在另一台裝置打開 W.A.L.L.，按「掃描 QR Code」或輸入這組碼，就會看到同一批圖。拿到這組碼的人都能看和修改你的圖，請收好；換手機或清除瀏覽器資料後，也要靠它找回圖面。</p>
        <div className="chips"><button className="chip" onClick={() => navigator.clipboard.writeText(showCode(code)).then(() => setMsg('已複製同步碼。'), () => setMsg('無法複製，請手動抄下。'))}>複製同步碼</button>
          <button className="chip" onClick={() => setShow(false)}>隱藏</button></div></>
      : <div className="chips"><button className="chip" onClick={() => setShow(true)}>顯示我的同步碼</button>
        <button className="chip" onClick={() => setState({ join: 'scan' })}>掃描 QR Code</button></div>)}
    <label className="field"><span>輸入另一台裝置的同步碼</span><span className="box">
      <input value={text} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={e => setText(e.target.value)} onKeyDown={e => e.stopPropagation()} />
      <button className="text" disabled={!text || busy} onClick={join}>連結</button></span></label>
    {msg && <p className="note" role="status">{msg}</p>}
  </>;
}

interface Local { folder: string; linked: boolean; cloud: boolean; last: { at: number; count: number; ok: boolean; error?: string } | null }
const local = async (path: string, body?: unknown): Promise<any> => {
  const r = await fetch(`/local/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Wall': '1' }, body: JSON.stringify(body) });
  if (!r.headers.get('content-type')?.includes('json')) throw new Error('not local');
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
};

export function BackupPanel() {
  const [cfg, setCfg] = useState<BackupConfig>({ every: 'off', time: '20:00', keep: 30 });
  const [status, setStatus] = useState<{ at: number; count: number; ok: boolean } | null>(null);
  const [pc, setPc] = useState<Local | null>(null), [folder, setFolder] = useState(''), [msg, setMsg] = useState('');
  const load = () => {
    call('backup-config').then(r => { if (r.status === 200) { if (r.data.config) setCfg(r.data.config); setStatus(r.data.status); } }).catch(() => {});
    if (onPc()) local('status').then(s => { setPc(s); setFolder(s.folder); }).catch(() => {});
  };
  useEffect(load, []);
  const set = async (p: Partial<BackupConfig>) => {
    const next = { ...cfg, ...p };
    setCfg(next);
    try { const r = await call('backup-config', 'PUT', next); setMsg(r.status === 200 ? '' : '排程沒有存成功，請再試一次。'); } catch { setMsg('現在連不上雲端，排程沒有存成功。'); }
  };
  const link = async () => {
    try { setPc(await local('folder', { folder, code: getCode() })); setMsg('已設定，這台電腦會依排程備份。'); } catch (e) { setMsg((e as Error).message || '設定失敗。'); }
  };
  return <>
    <h3>定時備份到電腦</h3>
    <div className="field"><span>頻率</span><div className="seg" role="group" aria-label="備份頻率">
      {([['off', '關閉'], ['hour', '每小時'], ['day', '每天'], ['week', '每週']] as const).map(([v, t]) => <button key={v} aria-pressed={cfg.every === v} onClick={() => set({ every: v })}>{t}</button>)}
    </div></div>
    {(cfg.every === 'day' || cfg.every === 'week') && <label className="field"><span>時間{cfg.every === 'week' && '（每週日）'}</span><span className="box">
      <input type="time" value={cfg.time} onChange={e => e.target.value && set({ time: e.target.value })} /></span></label>}
    {cfg.every !== 'off' && <div className="field"><span>保留份數</span><div className="seg" role="group" aria-label="保留份數">
      {[10, 30, 100].map(n => <button key={n} aria-pressed={cfg.keep === n} onClick={() => set({ keep: n })}>{n}</button>)}</div></div>}
    {pc ? <>
      <label className="field"><span>這台電腦的備份資料夾</span><span className="box">
        <input value={folder} placeholder="例如 D:\平面圖備份" onChange={e => setFolder(e.target.value)} onKeyDown={e => e.stopPropagation()} />
        <button className="text" disabled={!folder.trim()} onClick={link}>套用</button></span></label>
      {pc.linked && <div className="chips"><button className="chip" onClick={async () => { try { const s = await local('run', {}); setPc(s); setMsg(s.last?.ok ? `已備份 ${s.last.count} 張圖。` : s.last?.error || '備份失敗。'); } catch (e) { setMsg((e as Error).message); } }}>立即備份</button></div>}
    </> : <p className="note">備份資料夾要在電腦版（localhost:5566）的設定頁指定。電腦關機時不會備份，開機後會自動補做。</p>}
    {status && <p className={status.ok ? 'note' : 'note bad'}>上次備份：{new Date(status.at).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })}，{status.ok ? `${status.count} 張圖` : '失敗'}</p>}
    {msg && <p className="note" role="status">{msg}</p>}
  </>;
}

export function Snapshots() {
  const [list, setList] = useState<{ project: string; rev: number; day: string; name: string }[] | null>(null), [msg, setMsg] = useState('');
  const open = async () => { try { const r = await call('snapshots'); setList(r.data.snapshots ?? []); } catch { setMsg('現在連不上雲端。'); } };
  const restore = async (s: { project: string; rev: number; day: string }) => {
    try {
      const r = await call(`snapshots/${s.project}/${s.rev}`);
      if (r.status !== 200) throw new Error();
      const id = uid();
      applyRemote({ id, name: `${r.data.name}（${s.day}）`, updatedAt: Date.now(), plan: { ...emptyPlan(), ...JSON.parse(r.data.data) } }, true);
      changed.forEach(f => f(id));
      setMsg('已還原成一張新的圖，原本的圖不受影響。');
      setState({});
    } catch { setMsg('還原失敗，請再試一次。'); }
  };
  return <>
    <h3>雲端每日快照</h3>
    {!list ? <div className="chips"><button className="chip" onClick={open}>查看可還原的版本</button></div>
      : <ul className="list">{list.map(s => <li key={s.project + s.rev}><span className="open"><b>{s.name}</b><small>{s.day}</small></span><button className="text" onClick={() => restore(s)}>還原</button></li>)}
        {!list.length && <li className="note">還沒有快照。每天凌晨會自動存一份，保留 30 天。</li>}</ul>}
    {msg && <p className="note" role="status">{msg}</p>}
  </>;
}
