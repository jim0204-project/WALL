// 發布新版：全部檢查都通過才提高版本號、提交並推送到 GitHub。
//   npm run release -- "這版改了什麼" "第二項" --en "What changed" "Second item"
//   中文給中文介面看，--en 後面的給英文介面看
//   加 --minor 或 --major 提高較大的版本號；加 --dry 只檢查不推送
import { spawnSync } from 'node:child_process';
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
const npm = (...a) => { if (spawnSync(`npm ${a.join(' ')}`, { stdio: 'inherit', shell: true }).status !== 0) throw new Error(`npm ${a.join(' ')} 沒有通過`); };

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2), { notes, en } = notesOf(args), dry = args.includes('--dry');
  const FILE = 'public/version.json', before = readFileSync(FILE, 'utf8');
  let committed = false;
  try {
    if (!notes.length && !dry) throw new Error('請寫這版改了什麼，例如：npm run release -- "修正尺寸顯示" --en "Fixed dimensions"');
    if (en.length !== notes.length && !dry) throw new Error('中文和英文說明的項數要一樣。英文寫在 --en 後面。');
    if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') throw new Error('只能從 main 發布。');
    git('fetch', 'origin', 'main');
    if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') throw new Error('GitHub 上有這裡沒有的修改，請先 git pull。');
    const version = bump(JSON.parse(before).version, args.includes('--major') ? 'major' : args.includes('--minor') ? 'minor' : '');
    if (!dry) writeFileSync(FILE, `${JSON.stringify({ version, date: new Date().toLocaleDateString('sv-SE'), notes, en }, null, 2)}\n`);
    npm('test');
    npm('run', 'build');
    git('add', '-A');
    const bad = leaks(git('diff', '--cached', '--name-only').split('\n'), git('diff', '--cached', '--no-color'));
    if (bad.length) { git('reset', '-q'); throw new Error(`這些內容不能放上公開倉庫：${bad.join('、')}`); }
    if (dry) { git('reset', '-q'); console.log('檢查全部通過，沒有推送。'); } else {
      git('commit', '-m', `${version}: ${notes.join('; ')}${process.env.RELEASE_TRAILER ? `\n\n${process.env.RELEASE_TRAILER}` : ''}`);
      committed = true;
      git('push', 'origin', 'main');
      console.log(`已推送 ${version} 版。`);
    }
  } catch (e) {
    if (!committed) writeFileSync(FILE, before);
    console.error(`沒有${committed ? '推送' : '發布'}：${e.message}`);
    process.exitCode = 1;
  }
}
