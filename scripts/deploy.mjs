// 部署到「目前這個權杖或登入」所屬的 Cloudflare 帳號：沒有資料庫就建立，再更新資料表與程式。
//   node scripts/deploy.mjs            部署
//   node scripts/deploy.mjs --check    只檢查，不部署
//   node scripts/deploy.mjs --wanted   使用者在 App 裡按過「更新」才回傳成功（0）
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CONFIG = 'wrangler.site.jsonc', DB = 'wall-db', UPSTREAM = 'jim0204-project/WALL';
const wrangler = (args, show = true) => {
  const r = spawnSync(process.execPath, [path.resolve('node_modules/wrangler/bin/wrangler.js'), ...args], { encoding: 'utf8', stdio: ['ignore', show ? 'inherit' : 'pipe', 'inherit'] });
  if (r.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} 失敗 (failed)`);
  return r.stdout;
};

/** 找出這個帳號的資料庫；第一次部署時建立 */
export function database(run) {
  const find = () => { const t = run(['d1', 'list', '--json'], false); return JSON.parse(t.slice(t.indexOf('['))).find(d => d.name === DB)?.uuid; };
  let id = find();
  if (!id) { run(['d1', 'create', DB], false); id = find(); }
  if (!id) throw new Error('找不到也無法建立資料庫。請確認權杖有 D1 的編輯權限。\nThe database was not found and could not be created. Check that the token can edit D1.');
  return id;
}
/** repo 是執行部署的 GitHub 倉庫；不是原作者的就讓 App 詢問使用者要不要更新 */
export const configFor = (text, id, repo = '') => {
  const c = JSON.parse(text);
  c.d1_databases[0].database_id = id;
  if (repo && repo !== UPSTREAM) c.vars = { ...c.vars, SITE_REPO: repo };
  return JSON.stringify(c, null, 2);
};
/** 按下更新後一天內有效，避免部署一直失敗時不停重試 */
export const isWanted = (value, now) => { try { return now - JSON.parse(value).at < 24 * 3600e3; } catch { return false; } };

async function api(p, body) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/${p}`, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json' },
  });
  return (await r.json().catch(() => null))?.result ?? [];
}
/** 權杖只能看到一個帳號才繼續，避免部署到別人的帳號 */
async function account() {
  if (process.env.CLOUDFLARE_ACCOUNT_ID) return process.env.CLOUDFLARE_ACCOUNT_ID;
  const list = await api('accounts');
  if (list.length !== 1) throw new Error(list.length ? '這個權杖可以管理多個帳號。請重做一個只選一個帳號的權杖。\nThis token can manage more than one account. Create a new token for a single account.' : '權杖無效或權限不足。請依說明重做一個。\nThe token is not valid or lacks permissions. Create a new one as described in docs/self-hosting.md.');
  return (process.env.CLOUDFLARE_ACCOUNT_ID = list[0].id);
}
async function wanted() {
  const a = await account(), db = (await api(`accounts/${a}/d1/database?name=${DB}`)).find(d => d.name === DB);
  if (!db) return false; // 還沒第一次部署
  const r = await api(`accounts/${a}/d1/database/${db.uuid}/query`, { sql: "SELECT value FROM site WHERE key = 'wanted'" });
  return isWanted(r[0]?.results?.[0]?.value, Date.now());
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (process.argv.includes('--wanted')) {
      const yes = await wanted();
      console.log(yes ? 'Update requested.' : 'No update requested.');
      process.exitCode = yes ? 0 : 1;
    } else {
      if (process.env.CLOUDFLARE_API_TOKEN) await account();
      writeFileSync(CONFIG, configFor(readFileSync('wrangler.jsonc', 'utf8'), database(wrangler), process.env.GITHUB_REPOSITORY));
      if (process.argv.includes('--check')) wrangler(['deploy', '--dry-run', '--config', CONFIG]);
      else {
        wrangler(['d1', 'migrations', 'apply', DB, '--remote', '--config', CONFIG]);
        wrangler(['deploy', '--config', CONFIG]);
        wrangler(['d1', 'execute', DB, '--remote', '--config', CONFIG, '--command', "DELETE FROM site WHERE key = 'wanted'"], false);
      }
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { rmSync(CONFIG, { force: true }); }
}
