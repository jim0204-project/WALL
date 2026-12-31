import { tr } from './core/i18n';
import { useEffect, useRef, useState } from 'react';
import { codeFrom } from './core/link';
import { Page } from './Panels';
import { getCode, joinCode } from './sync';
import { relinkBackup } from './SyncPanel';
import { setState, useStore } from './store';

/** 從圖片或影格找 QR Code */
async function decode(src: CanvasImageSource, w: number, h: number, max: number, canvas: HTMLCanvasElement): Promise<string | null> {
  const jsQR = (await import('jsqr')).default, k = Math.min(1, max / Math.max(w, h));
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, canvas.width, canvas.height);
  return jsQR(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
}

function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null), file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState(''), [live, setLive] = useState(true), found = useRef(onCode);
  found.current = onCode;
  useEffect(() => {
    let on = true, stream: MediaStream | undefined, timer = 0;
    const canvas = document.createElement('canvas');
    const look = async () => {
      const v = video.current;
      if (!on || !v) return;
      if (v.videoWidth) {
        const text = await decode(v, v.videoWidth, v.videoHeight, 720, canvas).catch(() => null);
        if (!on) return;
        const code = text && codeFrom(text);
        if (code) { found.current(code); return; }
        if (text) setMsg(tr('這不是 W.A.L.L. 的 QR Code。'));
      }
      timer = window.setTimeout(look, 150);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('no camera');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
        if (!on) { stream.getTracks().forEach(t => t.stop()); return; }
        video.current!.srcObject = stream;
        await video.current!.play();
        look();
      } catch (e) {
        if (!on) return;
        setLive(false);
        setMsg((e as Error).name === 'NotAllowedError' ? tr('沒有相機權限。請在手機設定允許使用相機，或改用下方的照片。') : tr('這台裝置無法直接開啟相機，請改用下方的照片。'));
      }
    })();
    return () => { on = false; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  const photo = async (f: File) => {
    setMsg('');
    try {
      const img = await createImageBitmap(f), c = document.createElement('canvas');
      let text: string | null = null;
      for (const max of [1000, 1800, 500]) if ((text = await decode(img, img.width, img.height, max, c))) break;
      const code = text && codeFrom(text);
      if (code) onCode(code);
      else setMsg(text ? tr('這不是 W.A.L.L. 的 QR Code。') : tr('照片裡找不到 QR Code，請拍近一點、拍清楚。'));
    } catch { setMsg(tr('這張照片打不開，請換一張。')); }
  };
  return <>
    <p className="note">{tr('在另一台裝置點左上角圖名，按「顯示我的同步碼」，再把鏡頭對準 QR Code。')}</p>
    {live && <video ref={video} className="scan" playsInline muted aria-label={tr('相機畫面')} />}
    {msg && <p className="note" role="status">{msg}</p>}
    <div className="chips"><button className="chip" onClick={() => file.current!.click()}>{tr('用照片掃描')}</button></div>
    <input ref={file} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) photo(f); }} />
  </>;
}

/** 掃描 QR Code，或從連結打開時確認要不要連上 */
export function JoinPage() {
  const join = useStore(s => s.join)!, count = useStore(s => s.projects.length);
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const close = () => setState({ join: null });
  const go = async () => {
    setBusy(true);
    const r = await joinCode(join);
    setBusy(false);
    if (r === 'ok') { relinkBackup(); setState({ join: null, notice: tr('已連上，兩台裝置的圖會自動同步。') }); }
    else setMsg(r === 'offline' ? tr('現在連不上雲端，請稍後再試。') : tr('找不到這個圖庫，請在另一台裝置確認已同步，再掃一次。'));
  };
  if (join === 'scan') return <Page title={tr('掃描 QR Code')} onClose={close}><Scanner onCode={c => setState({ join: c })} /></Page>;
  const same = join === getCode(), safari = (navigator as { standalone?: boolean }).standalone === false;
  return (
    <Page title={tr('連結圖庫')} onClose={close}>
      {same ? <p className="note">{tr('這台裝置已經連著這個圖庫，不用再連一次。')}</p> : <>
        <p className="note">{tr('連上後，兩台裝置會看到同一批圖。')}{count > 0 && tr('這台裝置現有的 {n} 張圖也會併進去，對方看得到也能修改。', { n: count })}{tr('請只連結你自己或信任的人的圖庫。')}</p>
        {safari && <p className="note">{tr('你現在是在 Safari 裡。如果平常是從主畫面的 W.A.L.L. 圖示畫圖，請改在那裡按「掃描 QR Code」，因為兩邊的資料是分開的。')}</p>}
        <div className="chips">
          <button className="chip" aria-pressed="true" disabled={busy} onClick={go}>{busy ? tr('連結中') : tr('連結')}</button>
          <button className="chip" disabled={busy} onClick={close}>{tr('取消')}</button>
        </div>
        {msg && <p className="note bad" role="alert">{msg}</p>}
      </>}
    </Page>
  );
}
