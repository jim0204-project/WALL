import { tr } from './core/i18n';
import { useEffect, useState } from 'react';
import { canPickFolder, dropFolder, pickFolder, resumeFolder } from './folder';
import { local, onPc } from './local';
import { useStore } from './store';
import { getCode } from './sync';

/** 電腦上找得到的雲端硬碟資料夾，按一下就填入 */
export function Places({ sub, onPick }: { sub: string; onPick: (path: string) => void }) {
  const [list, setList] = useState<{ label: string; path: string }[]>([]);
  useEffect(() => { local('places').then(r => setList(r.places), () => {}); }, []);
  if (!list.length) return null;
  return <div className="chips" role="group" aria-label={tr('常用位置')}>{list.map(p => <button key={p.path} className="chip" onClick={() => onPick(`${p.path}\\${sub}`)}>{tr(p.label)}</button>)}</div>;
}

const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function Copy({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState('');
  return <button className="chip" onClick={() => navigator.clipboard.writeText(text).then(() => setDone(tr('已複製')), () => setDone(tr('無法複製')))}>{done || label}</button>;
}

/** iPhone 的網頁不能在背景寫檔，改由內建的「捷徑」每天把雲端備份存進指定資料夾 */
function ShortcutGuide() {
  const [open, setOpen] = useState(false), code = getCode();
  return <>
    <p className="note">{tr('iPhone 不讓網頁 App 自己寫入檔案，要用內建的「捷徑」App 自動備份。設定一次，之後每天會把全部的圖存到你選的資料夾，例如 iCloud 雲碟或「我的 iPhone」。')}</p>
    {!open || !code ? <div className="chips"><button className="chip" disabled={!code} onClick={() => setOpen(true)}>{tr('設定步驟')}</button></div> : <>
      <ol className="steps">
        <li>{tr('打開「捷徑」App，到「自動化」新增一個，選「特定時間」。時間選平常會用手機的時候，頻率選「每天」，並選「立即執行」。')}</li>
        <li>{tr('新增空白自動化，加入動作「取得 URL 內容」，貼上網址。')}<div className="chips"><Copy label={tr('複製網址')} text={`${location.origin}/api/backup/WALL-backup.json`} /></div></li>
        <li>{tr('展開這個動作，方法維持 GET，在「標頭」新增一項。鍵填')} <b>Authorization</b>{tr('，值貼上這個。')}<div className="chips"><Copy label={tr('複製值')} text={`Bearer ${code}`} /></div></li>
        <li>{tr('加入動作「儲存檔案」，關掉「詢問儲存位置」，選要放的資料夾，再打開「如果檔案存在則覆寫」。')}</li>
        <li>{tr('按執行試一次。資料夾裡出現 WALL-backup.json 就完成了。')}</li>
      </ol>
      <p className="note">{tr('複製的值含有你的同步碼，只貼在自己的捷徑裡。要還原時，到「我的平面圖」按「開啟檔案」選這個備份檔。')}</p>
      <div className="chips"><button className="chip" onClick={() => setOpen(false)}>{tr('收起')}</button></div>
    </>}
  </>;
}

export function AutoBackup() {
  const dir = useStore(s => s.dir), pc = useStore(s => s.saveFolder) !== null, [msg, setMsg] = useState('');
  if (pc || onPc()) return null; // 電腦版在「我的平面圖」與下面的定時備份指定資料夾
  const run = (f: () => Promise<void>) => async () => { setMsg(''); try { await f(); } catch (e) { setMsg((e as Error).message || tr('這個資料夾不能使用，請換一個。')); } };
  return <>
    <h3>{tr('自動備份到資料夾')}</h3>
    {canPickFolder() ? <>
      <p className={dir?.state === 'failed' ? 'note bad' : 'note'} role="status">{!dir ? tr('選一個資料夾，之後每次修改都會自動存成檔案。手機可以選內部儲存空間或系統列出的雲端硬碟。')
        : { on: tr('會自動存到「{a}」。', { a: dir.name }), ask: tr('瀏覽器需要你再同意一次，才能繼續存到「{a}」。', { a: dir.name }), failed: tr('存到「{a}」失敗，請確認資料夾還在，或換一個。', { a: dir.name }) }[dir.state]}</p>
      <div className="chips">
        {dir?.state === 'ask' && <button className="chip" aria-pressed="true" onClick={run(resumeFolder)}>{tr('繼續自動備份')}</button>}
        <button className="chip" onClick={run(pickFolder)}>{dir ? tr('換資料夾') : tr('選擇資料夾')}</button>
        {dir && <button className="chip" onClick={run(dropFolder)}>{tr('停止')}</button>}
      </div>
    </> : ios() ? <ShortcutGuide /> : <p className="note">{tr('這個瀏覽器不能自動寫入資料夾。請改用 Chrome 或 Edge，或到「我的平面圖」按「存檔」。')}</p>}
    {msg && <p className="note bad" role="alert">{msg}</p>}
  </>;
}
