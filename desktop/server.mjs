// 電腦版：在 5566 埠提供同一套 App，把 /api 轉給雲端，並依排程把圖存到指定資料夾
import { execFile } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { filesOf, isDue } from './backup.mjs';
import { places } from './places.mjs';
import { adopt, listFiles, readOne, saveTo } from './files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist'), PORT = Number(process.env.PORT) || 5566;
const conf = process.env.WALL_CONFIG || path.join(root, '.local', 'config.json');
let cfg = { cloud: '', folder: '', code: '', last: null, saveFolder: '', names: {} };
try { cfg = { ...cfg, ...JSON.parse(readFileSync(conf, 'utf8')) }; } catch { /* 第一次啟動 */ }
const save = () => { mkdirSync(path.dirname(conf), { recursive: true }); writeFileSync(conf, JSON.stringify(cfg, null, 2)); };
if (process.argv[2]) { cfg.cloud = new URL(process.argv[2]).origin; save(); }

const cloud = (p, init = {}) => fetch(`${cfg.cloud}/api/${p}`, {
  ...init, headers: { Authorization: `Bearer ${cfg.code}`, 'Content-Type': 'application/json', 'User-Agent': 'WALL-desktop' }, signal: AbortSignal.timeout(30000),
});

let running = null;
const backup = keep => (running ??= doBackup(keep).finally(() => { running = null; }));
async function doBackup(keep) {
  const at = Date.now();
  let count = 0, error = '';
  try {
    const r = await cloud('backup');
    if (!r.ok) throw new Error(`雲端回應 ${r.status}`);
    const files = filesOf((await r.json()).projects);
    count = files.length;
    if (count) {
      const base = path.join(cfg.folder, cfg.backupName || 'WALL 備份'), d = new Date(at), z = n => String(n).padStart(2, '0');
      const name = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
      const tmp = path.join(base, `.${name}`);
      await mkdir(tmp, { recursive: true });
      for (const f of files) await writeFile(path.join(tmp, f.name), f.text);
      await rename(tmp, path.join(base, name)); // 全部寫完才改成正式名稱，中斷時不會留下半份
      // 只清理自己依時間命名的資料夾
      const old = (await readdir(base, { withFileTypes: true })).filter(e => e.isDirectory() && /^\d{4}-\d\d-\d\d_\d{6}$/.test(e.name)).map(e => e.name).sort();
      for (const n of old.slice(0, Math.max(0, old.length - keep))) await rm(path.join(base, n), { recursive: true });
    }
  } catch (e) { error = `備份失敗：${e.message}`; }
  cfg.last = { at, count, ok: !error, error };
  save();
  await cloud('backup-config', { method: 'POST', body: JSON.stringify(cfg.last) }).catch(() => {});
}

async function tick() {
  if (!cfg.folder || !cfg.code || !cfg.cloud) return;
  try {
    const r = await cloud('backup-config');
    if (!r.ok) return;
    const { config } = await r.json();
    const good = cfg.last?.ok ? cfg.last.at : 0;
    if (config && isDue(config, good, Date.now())) await backup(config.keep);
  } catch { /* 離線：下次再試 */ }
}

const run = promisify(execFile), opt = { cwd: root, windowsHide: true };
const npm = a => run('cmd.exe', ['/c', 'npm', ...a], opt);
const UPSTREAM = process.env.WALL_UPSTREAM || 'https://github.com/jim0204-project/WALL.git';
const canUpdate = !process.env.WALL_NO_UPDATE && existsSync(path.join(root, '.git'));
/** 使用者在 App 裡按「更新」才會執行 */
let updating = null;
async function update() {
  try { await run('git', ['pull', '--ff-only', UPSTREAM, 'main'], opt); } catch (e) { throw new Error(`下載新版失敗，沿用現在的版本（${String(e.stderr || e.message).trim().split('\n').pop()}）`); }
  try { await npm(['ci']); await npm(['run', 'build']); } catch { throw new Error('新版安裝沒有完成，請再按一次更新。'); }
}

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', wasm: 'application/wasm', webmanifest: 'application/manifest+json' };
const body = async (req, max = 1_100_000) => {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Error('內容太大'); parts.push(c); }
  return Buffer.concat(parts);
};
const json = (res, status, v) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(v)); };
const status = () => ({ folder: cfg.folder, linked: !!(cfg.folder && cfg.code), cloud: !!cfg.cloud, url: cfg.cloud, last: cfg.last, saveFolder: cfg.saveFolder, canUpdate });
const usable = async v => {
  const dir = String(v ?? '').trim().replace(/^"|"$/g, '');
  if (!path.isAbsolute(dir)) throw new Error('請輸入完整路徑，例如 D:\\平面圖。');
  try { await mkdir(dir, { recursive: true }); if (!(await stat(dir)).isDirectory()) throw 0; } catch { throw new Error('這個資料夾無法建立或寫入。'); }
  return dir;
};
let queue = Promise.resolve(); // 存檔一個一個來，避免兩個分頁同時寫同一個檔

http.createServer(async (req, res) => {
  try {
    // 只接受本機網址；擋掉其他網站借瀏覽器呼叫這個服務
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) { res.writeHead(403).end(); return; }
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.startsWith('/local/')) {
      if (p === '/local/status' && req.method === 'GET') return json(res, 200, status());
      if (p === '/local/places' && req.method === 'GET') return json(res, 200, { places: await places() });
      if (p === '/local/files' && req.method === 'GET') return json(res, 200, { files: cfg.saveFolder ? await listFiles(cfg.saveFolder).catch(() => []) : [] });
      if (req.method !== 'POST' || req.headers['x-wall'] !== '1') return json(res, 403, { error: '不允許' });
      const b = JSON.parse((await body(req, 12_000_000)).toString() || '{}');
      if (p === '/local/update') {
        if (!canUpdate) return json(res, 400, { error: '這份電腦版不能自動更新。' });
        try { await (updating ??= update().finally(() => { updating = null; })); } catch (e) { return json(res, 500, { error: e.message }); }
        // 由 start.cmd 啟動時，結束後會自動用新版重新開啟
        const restart = process.env.WALL_LOOP === '1';
        json(res, 200, { restart });
        if (restart) setTimeout(() => process.exit(75), 500);
        return;
      }
      if (p === '/local/folder') {
        let dir;
        if (!/^[a-z2-7]{26}$/.test(b.code ?? '')) return json(res, 400, { error: '還沒有連上雲端，請先完成同步。' });
        try { dir = await usable(b.folder); } catch (e) { return json(res, 400, { error: e.message }); }
        // 備份子資料夾的名稱跟著介面語言；已經有備份的沿用原本的名稱
        const names = ['WALL 備份', 'WALL backups'], had = names.find(n => existsSync(path.join(dir, n)));
        if (had || b.lang) cfg.backupName = had ?? names[b.lang === 'en' ? 1 : 0];
        Object.assign(cfg, { folder: dir, code: b.code });
        save();
        tick();
        return json(res, 200, status());
      }
      if (p === '/local/save-folder') {
        try { cfg.saveFolder = await usable(b.folder); } catch (e) { return json(res, 400, { error: e.message }); }
        cfg.names = {};
        save();
        return json(res, 200, status());
      }
      if (p === '/local/file-save' || p === '/local/file-read' || p === '/local/file-adopt') {
        if (!cfg.saveFolder) return json(res, 400, { error: '請先設定存檔資料夾。' });
        if (p === '/local/file-read') { try { return json(res, 200, { text: await readOne(cfg.saveFolder, b.file) }); } catch { return json(res, 400, { error: '這個檔案打不開。' }); } }
        if (!/^[\w-]{6,64}$/.test(b.id ?? '') || (p === '/local/file-save' && typeof b.text !== 'string')) return json(res, 400, { error: '資料不完整。' });
        const job = queue.then(() => (p === '/local/file-adopt' ? adopt(cfg.saveFolder, cfg.names, b.file, b.id) : saveTo(cfg.saveFolder, cfg.names, b)));
        queue = job.catch(() => {});
        try { const r = await job; save(); return json(res, 200, r ?? {}); } catch { return json(res, 500, { error: `無法寫入 ${cfg.saveFolder}` }); }
      }
      if (p === '/local/run') {
        if (!cfg.folder) return json(res, 400, { error: '請先設定備份資料夾。' });
        const c = await cloud('backup-config').then(r => r.json()).catch(() => null);
        await backup(c?.config?.keep ?? 30);
        return json(res, 200, status());
      }
      return json(res, 404, { error: '沒有這個功能' });
    }
    if (p.startsWith('/api/')) {
      if (!cfg.cloud) return json(res, 503, { error: '尚未設定雲端網址' });
      const r = await fetch(cfg.cloud + p, {
        method: req.method, body: ['GET', 'HEAD'].includes(req.method) ? undefined : await body(req), signal: AbortSignal.timeout(20000),
        headers: { Authorization: req.headers.authorization ?? '', 'Content-Type': 'application/json', 'User-Agent': 'WALL-desktop' },
      });
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' });
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    let file = path.join(dist, p);
    if (!file.startsWith(dist + path.sep) || !path.extname(file) || !existsSync(file)) file = path.join(dist, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream', 'Cache-Control': p.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache' });
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch (e) { if (!res.headersSent) json(res, 502, { error: String(e.message) }); else res.destroy(); }
}).on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `${PORT} 埠已被其他程式使用，W.A.L.L. 可能已經開著。\nPort ${PORT} is in use. W.A.L.L. may already be open.` : e);
  process.exit(1);
}).listen(PORT, '127.0.0.1', () => console.log(`W.A.L.L. 電腦版 (desktop version): http://localhost:${PORT}`));

tick();
setInterval(tick, 60e3);
