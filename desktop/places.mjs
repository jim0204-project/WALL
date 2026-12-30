// 找出這台電腦上已安裝的雲端硬碟資料夾
import { stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const isDir = p => stat(p).then(s => s.isDirectory(), () => false);
export async function places(home = os.homedir(), drives = [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map(d => `${d}:\\`)) {
  const out = [], add = async (label, p) => { if (await isDir(p)) out.push({ label, path: p }); };
  await add('iCloud 雲碟', path.join(home, 'iCloudDrive'));
  // Google 雲端硬碟會掛成一個磁碟，或放在使用者資料夾裡
  for (const base of [...drives, path.join(home, 'Google Drive'), home]) for (const n of ['我的雲端硬碟', 'My Drive']) await add('Google 雲端硬碟', path.join(base, n));
  if (process.env.OneDrive) await add('OneDrive', process.env.OneDrive);
  await add('文件', path.join(home, 'Documents'));
  return out.filter((p, i) => out.findIndex(q => q.path === p.path) === i);
}
