export interface Release { version: string; date: string; notes: string[] }

export function parseRelease(v: any): Release | null {
  if (!/^\d+\.\d+\.\d+$/.test(v?.version ?? '')) return null;
  return { version: v.version, date: String(v.date ?? ''), notes: (Array.isArray(v.notes) ? v.notes : []).filter((n: unknown) => typeof n === 'string').slice(0, 8) };
}
/** a 比 b 新 */
export function newer(a: string, b: string): boolean {
  const p = a.split('.').map(Number), q = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return p[i] > q[i];
  return false;
}
