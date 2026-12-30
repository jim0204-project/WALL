import { expect, it } from 'vitest';
import { writeDoc } from './mirror';

const folder = () => {
  const files = new Map<string, string>();
  const gone = () => Object.assign(new Error(), { name: 'NotFoundError' });
  const dir = {
    getFileHandle: async (n: string, o?: { create?: boolean }) => {
      if (!files.has(n)) { if (!o?.create) throw gone(); files.set(n, ''); }
      return { getFile: async () => ({ text: async () => files.get(n)! }), createWritable: async () => { let t = ''; return { write: async (s: string) => { t += s; }, close: async () => { files.set(n, t); } }; } };
    },
    removeEntry: async (n: string) => { files.delete(n); },
  } as unknown as FileSystemDirectoryHandle;
  return { files, dir };
};
const doc = (id: string, name: string, updatedAt: number) => ({ id, name, updatedAt, text: JSON.stringify({ id, name, updatedAt }) });

it('同名各存一檔、改名跟著改、不蓋別人的檔案', async () => {
  const { files, dir } = folder(), names = {};
  files.set('家.wall', '不是我的');
  await writeDoc(dir, names, doc('a', '家', 1));
  await writeDoc(dir, names, doc('b', '家', 1));
  expect([...files.keys()]).toEqual(['家.wall', '家 (2).wall', '家 (3).wall']);
  await writeDoc(dir, names, doc('a', '新/家', 2));
  expect([...files.keys()].sort()).toEqual(['家 (3).wall', '家.wall', '新_家.wall'].sort());
  expect(files.get('家.wall')).toBe('不是我的');
});
it('資料夾裡的版本較新時不覆蓋，改名也一樣', async () => {
  const { files, dir } = folder(), names = {};
  await writeDoc(dir, names, doc('a', '家', 1));
  files.set('家.wall', doc('a', '家', 9).text);
  expect(await writeDoc(dir, names, doc('a', '家', 5))).toBe('newer');
  expect(await writeDoc(dir, names, doc('a', '別名', 5))).toBe('newer');
  expect([...files]).toEqual([['家.wall', doc('a', '家', 9).text]]);
});
