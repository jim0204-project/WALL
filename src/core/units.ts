import { tr } from './i18n';
import type { LengthUnit, Settings } from './types';

// 精確分數：1 台尺 = 10/33 公尺；1 坪 = 400/121 平方公尺
export const MM_PER: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000, chi: 10000 / 33 };
export const UNIT_NAME: Record<LengthUnit, string> = { mm: '公釐', cm: '公分', m: '公尺', chi: '台尺' };
export const M2_PER_PING = 400 / 121;

export const toUnit = (mm: number, u: LengthUnit) => mm / MM_PER[u];

const trim = (v: number, d: number) => {
  const s = v.toFixed(d);
  return Number(s) === 0 ? (0).toFixed(d) : s;
};

export const fmtLen = (mm: number, s: Settings, withUnit = false) =>
  trim(toUnit(mm, s.lengthUnit), s.lengthDecimals) + (withUnit ? ` ${tr(UNIT_NAME[s.lengthUnit])}` : '');

/** 輸入框用：比畫面多留位數並去掉尾端的 0；沒改字就不會寫回 */
export const editLen = (mm: number, u: LengthUnit) => String(Number(toUnit(mm, u).toFixed({ mm: 1, cm: 2, m: 4, chi: 3 }[u])));

export function fmtArea(mm2: number, s: Settings): string[] {
  const m2 = mm2 / 1e6;
  const a = `${trim(m2, s.areaDecimals)} m²`;
  const b = `${trim(m2 / M2_PER_PING, s.areaDecimals)} ${tr('坪')}`;
  return s.areaUnit === 'm2' ? [a] : s.areaUnit === 'ping' ? [b] : [a, b];
}

/** 解析輸入的長度，回傳公釐；看不懂就回傳 null */
export function parseLen(text: string, u: LengthUnit): number | null {
  const t = text.trim();
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const v = Number(t) * MM_PER[u];
  return Number.isFinite(v) ? v : null;
}
