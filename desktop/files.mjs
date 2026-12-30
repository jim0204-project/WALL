// 電腦版的存檔資料夾：每張平面圖一個 .wall 檔，檔名跟著圖名
import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const clean = s => String(s).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || '平面圖';
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
/** 檔案開頭的資訊；不是 W.A.L.L. 檔就回傳 null */
async function info(file) {
  try {
    const r = JSON.parse(await readFile(file, 'utf8'));
    return r?.format === 'wall' ? { id: typeof r.id === 'string' ? r.id : '', name: String(r.name ?? ''), updatedAt: Number(r.updatedAt) || 0 } : null;
  } catch { return null; }
}
const there = f => stat(f).then(() => true, () => false);

/** 存一張圖。names 記住每張圖的檔名；別人的檔案絕不覆蓋，檔案比 App 新時也不覆蓋 */
export async function saveTo(dir, names, { id, name, updatedAt, text }) {
  const base = RESERVED.test(clean(name)) ? `${clean(name)}_` : clean(name);
  const old = names[id], alive = old && (await info(path.join(dir, old)))?.id === id ? old : null;
  let file = '';
  for (let n = 1; !file; n++) {
    const f = `${base}${n > 1 ? ` (${n})` : ''}.wall`;
    if (f === alive || !(await there(path.join(dir, f))) || (await info(path.join(dir, f)))?.id === id) file = f;
  }
  for (const f of new Set([file, alive ?? file])) {
    const now = await info(path.join(dir, f));
    if (now?.id === id && now.updatedAt > updatedAt) return { file: f, newer: true };
  }
  const tmp = path.join(dir, `.${id}.tmp`);
  await writeFile(tmp, text);
  if (alive && alive !== file) await rename(path.join(dir, alive), path.join(dir, file)); // 圖改名，檔案也改名
  await rename(tmp, path.join(dir, file));
  names[id] = file;
  return { file };
}

export async function listFiles(dir) {
  const all = (await readdir(dir, { withFileTypes: true })).filter(e => e.isFile() && /^[^.].*\.wall$/i.test(e.name)).slice(0, 500);
  const out = await Promise.all(all.map(async e => { const i = await info(path.join(dir, e.name)); return i && { file: e.name, ...i, updatedAt: i.updatedAt || (await stat(path.join(dir, e.name))).mtimeMs }; }));
  return out.filter(Boolean).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** 從資料夾打開的檔案在 App 裡成為新的一張圖：之後沿用同一個檔，不另存一份 */
export async function adopt(dir, names, file, id) {
  const r = JSON.parse(await readOne(dir, file));
  if (r?.format !== 'wall') throw new Error('不是 W.A.L.L. 檔');
  const tmp = path.join(dir, `.${id}.tmp`);
  await writeFile(tmp, JSON.stringify({ ...r, id }, null, 1));
  await rename(tmp, path.join(dir, file));
  names[id] = file;
}

export async function readOne(dir, file) {
  if (typeof file !== 'string' || path.basename(file) !== file || !/^[^.].*\.wall$/i.test(file)) throw new Error('檔名不正確');
  return readFile(path.join(dir, file), 'utf8');
}
