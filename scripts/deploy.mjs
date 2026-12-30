// 部署到「目前這個權杖或登入」所屬的 Cloudflare 帳號：沒有資料庫就建立，再更新資料表與程式。
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const bin = path.resolve('node_modules/wrangler/bin/wrangler.js');
const CONFIG = 'wrangler.site.jsonc', DB = 'wall-db';
const wrangler = (args, show = true) => {
  const r = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', stdio: ['ignore', show ? 'inherit' : 'pipe', 'inherit'] });
  if (r.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} 失敗`);
  return r.stdout;
};

/** 找出這個帳號的資料庫；第一次部署時建立 */
export function database(run) {
  const find = () => { const t = run(['d1', 'list', '--json'], false); return JSON.parse(t.slice(t.indexOf('['))).find(d => d.name === DB)?.uuid; };
  let id = find();
  if (!id) { run(['d1', 'create', DB], false); id = find(); }
  if (!id) throw new Error('找不到也無法建立資料庫。請確認權杖有 D1 的編輯權限。');
  return id;
}
export const configFor = (text, id) => {
  const c = JSON.parse(text);
  c.d1_databases[0].database_id = id;
  return JSON.stringify(c, null, 2);
};

/** 有權杖時先確認帳號：權杖只能看到一個帳號才繼續，避免部署到別人的帳號 */
async function account() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token || process.env.CLOUDFLARE_ACCOUNT_ID) return;
  const r = await fetch('https://api.cloudflare.com/client/v4/accounts', { headers: { Authorization: `Bearer ${token}` } });
  const list = (await r.json().catch(() => null))?.result ?? [];
  if (list.length !== 1) throw new Error(list.length ? '這個權杖可以管理多個帳號。請重做一個只選一個帳號的權杖。' : '權杖無效或權限不足。請依說明重做一個。');
  process.env.CLOUDFLARE_ACCOUNT_ID = list[0].id;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    await account();
    writeFileSync(CONFIG, configFor(readFileSync('wrangler.jsonc', 'utf8'), database(wrangler)));
    if (process.argv.includes('--check')) wrangler(['deploy', '--dry-run', '--config', CONFIG]);
    else {
      wrangler(['d1', 'migrations', 'apply', DB, '--remote', '--config', CONFIG]);
      wrangler(['deploy', '--config', CONFIG]);
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { rmSync(CONFIG, { force: true }); }
}
