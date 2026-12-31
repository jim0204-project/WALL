export interface Release { version: string; date: string; notes: string[]; /** 英文介面顯示的說明；舊版沒有 */ en: string[] }

export function parseRelease(v: any): Release | null {
  if (!/^\d+\.\d+\.\d+$/.test(v?.version ?? '')) return null;
  const list = (x: unknown): string[] => (Array.isArray(x) ? x : []).filter(n => typeof n === 'string').slice(0, 8);
  return { version: v.version, date: String(v.date ?? ''), notes: list(v.notes), en: list(v.en) };
}
/** a 比 b 新 */
export function newer(a: string, b: string): boolean {
  const p = a.split('.').map(Number), q = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return p[i] > q[i];
  return false;
}
