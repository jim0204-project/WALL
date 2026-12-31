import { en } from './en';

export type Lang = 'zh' | 'en';
/** 兩種語言都看得懂的標題，選錯了也找得回來 */
export const LANG_LABEL = '語言 Language';
export const LANGS: [Lang, string][] = [['zh', '繁體中文'], ['en', 'English']];

let lang: Lang = 'zh';
export const getLang = () => lang;
export function setLang(l: Lang) {
  lang = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l === 'en' ? 'en' : 'zh-Hant';
}
/** 日期時間的寫法 */
export const locale = () => (lang === 'en' ? 'en-GB' : 'zh-TW');

type Vars = Record<string, string | number>;
/**
 * 介面文字。原文就是中文，英文在 en.ts；沒有英文時顯示中文。
 * {a} 代入 vars；英文裡的 {s} 依第一個數字決定要不要加 s。
 * 同一個中文在不同地方要翻成不同英文時，在後面加「|用途」區分。
 */
export function tr(zh: string, vars: Vars = {}): string {
  const text = lang === 'en' && Object.hasOwn(en, zh) ? en[zh] : zh.replace(/\|\w+$/, '');
  const n = Object.values(vars).find(v => typeof v === 'number');
  return text.replace(/\{(\w+)\}/g, (all, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : k === 's' && lang === 'en' ? (n === 1 ? '' : 's') : all));
}

/** 電腦版服務傳回的訊息帶有路徑或原因，對照範本再翻譯 */
export const SERVER = ['無法寫入 {a}', '下載新版失敗，沿用現在的版本（{a}）', '備份失敗：{a}', '雲端回應 {a}'];
export function fromServer(msg: string): string {
  if (lang === 'zh' || Object.hasOwn(en, msg)) return tr(msg);
  for (const k of SERVER) {
    const [head, tail] = k.split('{a}');
    if (msg.startsWith(head) && msg.endsWith(tail)) return tr(k, { a: fromServer(msg.slice(head.length, msg.length - tail.length)) });
  }
  return msg;
}
