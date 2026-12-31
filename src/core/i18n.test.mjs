import { readdirSync, readFileSync } from 'node:fs';
import { parseSync } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from './en';
import { GROUPS } from './furniture';
import { fromServer, SERVER, setLang, tr } from './i18n';

const HAN = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;
const list = dir => readdirSync(dir).filter(f => /\.tsx?$/.test(f) && !/\.(test|d)\.ts$/.test(f) && !['en.ts', 'i18n.ts'].includes(f)).map(f => dir + f);

/** 找出程式裡所有中文：wrapped 是交給 tr() 的，raw 是在函式裡卻沒有交給 tr() 的 */
function scan(file) {
  const src = readFileSync(file, 'utf8'), { program, errors } = parseSync(file, src), all = [], raw = [];
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  const visit = (n, fn, parent) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(k => visit(k, fn, parent)); return; }
    const inTr = parent?.type === 'CallExpression' && parent.callee.name === 'tr' && parent.arguments[0] === n;
    if (n.type === 'Literal' && typeof n.value === 'string' && HAN.test(n.value)) { all.push(n.value); if (fn && !inTr) raw.push(n.value); }
    if (n.type === 'JSXText' && HAN.test(n.value)) raw.push(n.value.trim());
    if (n.type === 'TemplateLiteral' && n.quasis.some(k => HAN.test(k.value.cooked))) raw.push(src.slice(n.start, n.end));
    if (n.type?.startsWith('TS') && !/Expression$/.test(n.type)) return;
    const inner = fn || /Function/.test(n.type ?? '');
    for (const k of Object.keys(n)) if (k !== 'type') visit(n[k], inner, n.type ? n : parent);
  };
  visit(program, false, null);
  return { all, raw };
}
const files = [...list('src/'), ...list('src/core/')].map(f => ({ f, ...scan(f) }));
/** 電腦版服務會傳到畫面上的錯誤 */
const server = [...readFileSync('desktop/server.mjs', 'utf8').matchAll(/(?:new Error\(|error: )'((?:[^'\\]|\\.)*)'/g)].map(m => m[1].replace(/\\\\/g, '\\')).filter(s => HAN.test(s));
const used = new Set([...files.flatMap(f => f.all), ...GROUPS.map(g => `${g}|g`), ...server, ...SERVER, 'iCloud 雲碟', 'Google 雲端硬碟', '文件']);

afterEach(() => setLang('zh'));

describe('英文介面沒有漏翻', () => {
  it('畫面上的中文都經過 tr()', () => { expect(files.filter(f => f.raw.length).map(f => [f.f, f.raw])).toEqual([]); });
  it('每一句都有英文', () => { expect([...used].filter(k => !Object.hasOwn(en, k) && !GROUPS.includes(k))).toEqual([]); });
  it('沒有用不到的英文', () => { expect(Object.keys(en).filter(k => !used.has(k))).toEqual([]); });
  it('英文裡沒有夾中文，代入的位置也沒有少', () => {
    for (const [zh, text] of Object.entries(en)) {
      expect(text).not.toMatch(HAN);
      const slots = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).filter(k => k !== 's').sort();
      expect([zh, slots(text)]).toEqual([zh, slots(zh)]);
    }
  });
});

it('切換語言、代入數字與單複數', () => {
  expect(tr('{n} 張圖', { n: 2 })).toBe('2 張圖');
  expect(tr('關閉|close')).toBe('關閉');
  setLang('en');
  expect([1, 2, 0].map(n => tr('{n} 張圖', { n }))).toEqual(['1 plan', '2 plans', '0 plans']);
  expect([tr('關閉'), tr('關閉|close')]).toEqual(['Off', 'Close']);
  expect(tr('信義區')).toBe('信義區');
});
it('翻譯電腦版服務傳回的訊息', () => {
  expect(fromServer('備份失敗：雲端回應 500')).toBe('備份失敗：雲端回應 500');
  setLang('en');
  expect(fromServer('備份失敗：雲端回應 500')).toBe('Backup failed: the cloud answered 500');
  expect(fromServer('無法寫入 D:\\圖')).toBe('Can\'t write to D:\\圖');
  expect(fromServer('fetch failed')).toBe('fetch failed');
});
