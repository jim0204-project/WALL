import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { adopt, listFiles, readOne, saveTo } from './files.mjs';

let dir;
beforeEach(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'wall-')); });
afterEach(() => rm(dir, { recursive: true }));
const doc = (id, name, updatedAt, extra = '') => ({ id, name, updatedAt, text: JSON.stringify({ format: 'wall', id, name, updatedAt, plan: { extra } }) });

it('同名的兩張圖各存一個檔；再存一次寫回同一個', async () => {
  const names = {};
  await saveTo(dir, names, doc('aaaaaa', '信義區', 1));
  await saveTo(dir, names, doc('bbbbbb', '信義區', 1));
  await saveTo(dir, names, doc('aaaaaa', '信義區', 2, '新'));
  expect((await readdir(dir)).sort()).toEqual(['信義區 (2).wall', '信義區.wall']);
  expect(await readFile(path.join(dir, '信義區.wall'), 'utf8')).toContain('新');
});
it('改名時檔案跟著改名', async () => {
  const names = {};
  await saveTo(dir, names, doc('aaaaaa', '舊名', 1));
  await saveTo(dir, names, doc('aaaaaa', 'A/B:樓', 2));
  expect(await readdir(dir)).toEqual(['A_B_樓.wall']);
});
it('不覆蓋別人的檔案，也不覆蓋比較新的檔案', async () => {
  await writeFile(path.join(dir, '家.wall'), '其他程式的內容');
  const names = {};
  expect(await saveTo(dir, names, doc('aaaaaa', '家', 5))).toEqual({ file: '家 (2).wall' });
  await writeFile(path.join(dir, '家 (2).wall'), doc('aaaaaa', '家', 9, '手機改的').text);
  expect(await saveTo(dir, names, doc('aaaaaa', '家', 6))).toMatchObject({ newer: true });
  expect(await saveTo(dir, names, doc('aaaaaa', '改名', 6))).toMatchObject({ newer: true });
  expect(await readFile(path.join(dir, '家 (2).wall'), 'utf8')).toContain('手機改的');
  expect(await readFile(path.join(dir, '家.wall'), 'utf8')).toBe('其他程式的內容');
});
it('從資料夾打開後沿用同一個檔', async () => {
  const names = {};
  await saveTo(dir, names, doc('aaaaaa', '家', 5));
  await adopt(dir, names, '家.wall', 'cccccc');
  expect(await saveTo(dir, names, doc('cccccc', '家', 6))).toEqual({ file: '家.wall' });
  expect(await readdir(dir)).toEqual(['家.wall']);
});
it('只列出 W.A.L.L. 檔；不能讀資料夾以外的檔案', async () => {
  await saveTo(dir, {}, doc('aaaaaa', '家', 5));
  await writeFile(path.join(dir, '壞的.wall'), 'x');
  await writeFile(path.join(dir, 'a.txt'), 'x');
  expect(await listFiles(dir)).toEqual([{ file: '家.wall', id: 'aaaaaa', name: '家', updatedAt: 5 }]);
  for (const f of ['../家.wall', '..\\家.wall', 'C:\\家.wall', 'a.txt', '', null]) await expect(readOne(dir, f)).rejects.toThrow();
  expect(await readOne(dir, '家.wall')).toContain('aaaaaa');
});
