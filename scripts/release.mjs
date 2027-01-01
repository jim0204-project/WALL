// 發布新版：測試、建置、重做中英文介紹圖，全部通過才提高版本號、提交並推送到 GitHub。
//   npm run release -- "這版改了什麼" "第二項" --en "What changed" "Second item"
//   中文給中文介面看，--en 後面的給英文介面看
//   有新功能時加 --minor（大改版用 --major），並先更新 README.md 與 README.en.md
//   加 --dry 只檢查並重做介紹圖，不推送
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function bump(v, kind) {
  const [a, b, c] = v.split('.').map(Number);
  return kind === 'major' ? `${a + 1}.0.0` : kind === 'minor' ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
}
/** --en 之前是中文說明，之後是英文說明 */
export function notesOf(args) {
  const at = args.includes('--en') ? args.indexOf('--en') : args.length, text = a => !a.startsWith('--');
  return { notes: args.slice(0, at).filter(text), en: args.slice(at + 1).filter(text) };
}
/** 有新功能的版本，中英文介紹都要跟著改過；回傳還沒改的 */
export const staleDocs = (changed, kind) => (kind ? ['README.md', 'README.en.md'].filter(f => !changed.includes(f)) : []);
/** GitHub 上的改版紀錄也寫兩種語言 */
export const message = (version, notes, en, trailer) => [`${version}: ${notes.join('; ')}`, en.join('; '), trailer].filter(Boolean).join('\n\n');
/** 倉庫是公開的：擋下密鑰檔、權杖與正式網址 */
export function leaks(files, diff) {
  const bad = files.filter(f => /(^|\/)(\.env|\.dev\.vars|\.local\/|.*\.(pem|key|wall)$)/.test(f));
  const added = diff.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  if (/https:\/\/[\w-]+\.[\w-]+\.workers\.dev/.test(added)) bad.push('workers.dev 網址');
  if (/gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|BEGIN [A-Z ]*PRIVATE KEY/.test(added)) bad.push('權杖或私鑰');
  return bad;
}

const git = (...a) => {
  const r = spawnSync('git', a, { encoding: 'utf8', maxBuffer: 1e8 });
  if (r.status !== 0) throw new Error(`git ${a[0]} 失敗：${r.stderr.trim()}`);
  return r.stdout.trim();
};
/** 各跑各的，結束時才一次印出結果，免得混在一起 */
const npm = cmd => new Promise((ok, no) => {
  const p = spawn(`npm ${cmd}`, { shell: true }), out = [];
  for (const s of [p.stdout, p.stderr]) s.on('data', d => out.push(d));
  p.on('error', no).on('close', code => { process.stdout.write(Buffer.concat(out)); if (code === 0) ok(); else no(new Error(`npm ${cmd} 沒有通過`)); });
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2), { notes, en } = notesOf(args), dry = args.includes('--dry');
  const FILE = 'public/version.json', kind = args.includes('--major') ? 'major' : args.includes('--minor') ? 'minor' : '';
  const saved = [FILE, 'docs/intro.png', 'docs/intro.en.png'].map(f => [f, readFileSync(f)]);
  let committed = false;
  try {
    if (!notes.length && !dry) throw new Error('請寫這版改了什麼，例如：npm run release -- "修正尺寸顯示" --en "Fixed dimensions"');
    if (en.length !== notes.length && !dry) throw new Error('中文和英文說明的項數要一樣。英文寫在 --en 後面。');
    if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') throw new Error('只能從 main 發布。');
    git('fetch', 'origin', 'main');
    if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') throw new Error('GitHub 上有這裡沒有的修改，請先 git pull。');
    const stale = staleDocs(git('diff', '--name-only', git('log', '-1', '--format=%H', '--', FILE)).split('\n'), kind);
    if (stale.length) throw new Error(`新功能還沒寫進介紹：${stale.join('、')}`);
    const version = bump(JSON.parse(saved[0][1]).version, kind);
    if (!dry) writeFileSync(FILE, `${JSON.stringify({ version, date: new Date().toLocaleDateString('sv-SE'), notes, en }, null, 2)}\n`);
    const failed = (await Promise.allSettled([npm('test'), npm('run build')])).find(r => r.reason);
    if (failed) throw failed.reason;
    await npm('run intro');
    git('add', '-A');
    const bad = leaks(git('diff', '--cached', '--name-only').split('\n'), git('diff', '--cached', '--no-color'));
    if (bad.length) { git('reset', '-q'); throw new Error(`這些內容不能放上公開倉庫：${bad.join('、')}`); }
    if (dry) { git('reset', '-q'); console.log('檢查全部通過，介紹圖已重做，沒有推送。'); } else {
      git('commit', '-m', message(version, notes, en, process.env.RELEASE_TRAILER));
      committed = true;
      git('push', 'origin', 'main');
      console.log(`已推送 ${version} 版。`);
    }
  } catch (e) {
    if (!committed) for (const [f, data] of saved) writeFileSync(f, data);
    console.error(`沒有${committed ? '推送' : '發布'}：${e.message}`);
    process.exitCode = 1;
  }
}
