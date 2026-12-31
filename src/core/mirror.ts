import { tr } from './i18n';
/** 把一張圖寫進使用者選的資料夾（瀏覽器的資料夾權限）。規則與電腦版相同：不蓋掉別人的檔案，也不蓋掉較新的檔案 */
export interface Doc { id: string; name: string; updatedAt: number; text: string }
export const fileName = (s: string) => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || tr('平面圖');

type Info = 'free' | { id: string; updatedAt: number };
async function look(dir: FileSystemDirectoryHandle, name: string): Promise<Info> {
  let h: FileSystemFileHandle;
  try { h = await dir.getFileHandle(name); } catch (e) { if ((e as Error).name === 'NotFoundError') return 'free'; throw e; }
  try { const r = JSON.parse(await (await h.getFile()).text()); return { id: String(r?.id ?? ''), updatedAt: Number(r?.updatedAt) || 0 }; } catch { return { id: '', updatedAt: 0 }; }
}

export async function writeDoc(dir: FileSystemDirectoryHandle, names: Record<string, string>, doc: Doc): Promise<'saved' | 'newer'> {
  const base = fileName(doc.name), old = names[doc.id];
  const was = old ? await look(dir, old) : 'free', mine = was !== 'free' && was.id === doc.id;
  if (mine && was.updatedAt > doc.updatedAt) return 'newer';
  let file = '';
  for (let n = 1; !file; n++) {
    const f = `${base}${n > 1 ? ` (${n})` : ''}.wall`, at = await look(dir, f);
    if (at !== 'free' && at.id !== doc.id) continue;
    if (at !== 'free' && at.updatedAt > doc.updatedAt) return 'newer';
    file = f;
  }
  const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
  await w.write(doc.text);
  await w.close();
  names[doc.id] = file;
  if (mine && old !== file) await dir.removeEntry(old); // 圖改名：新檔寫好後才移除自己的舊檔
  return 'saved';
}
