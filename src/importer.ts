import { tr } from './core/i18n';
import type { UnderData } from './core/trace';

export type Imported =
  | { kind: 'plan'; data: UnderData; scale: number; note?: string }
  | { kind: 'model'; glb?: ArrayBuffer; ext: string; bytes: ArrayBuffer };

const INS: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 10: 914.4, 14: 100 };

/** 圖檔沒寫單位時，依整張圖的大小猜 */
export const guessScale = (size: number) => (size < 150 ? 1000 : size < 2500 ? 10 : 1);

async function readDxf(text: string): Promise<{ data: UnderData; scale: number }> {
  const { parseString, toPolylines, config } = await import('dxf');
  config.verbose = false;
  const parsed = parseString(text), { polylines } = toPolylines(parsed);
  const layers: string[] = [], lines: UnderData['lines'] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polylines) {
    const v = p.vertices.filter(q => Number.isFinite(q[0]) && Number.isFinite(q[1]));
    if (v.length < 2) continue;
    const name = p.layer?.name ?? '0';
    let layer = layers.indexOf(name);
    if (layer < 0) layer = layers.push(name) - 1;
    for (const [x, y] of v) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    lines.push({ layer, pts: v.flatMap(q => [q[0], q[1]]) });
  }
  if (!lines.length) throw new Error('empty');
  // CAD 的 y 軸向上，且圖常離原點很遠：翻轉並移到原點
  for (const l of lines) for (let i = 0; i < l.pts.length; i += 2) { l.pts[i] -= x0; l.pts[i + 1] = y1 - l.pts[i + 1]; }
  const w = x1 - x0, h = y1 - y0;
  return { data: { layers, lines, w, h }, scale: INS[Number(parsed.header?.insUnits)] ?? guessScale(Math.max(w, h)) };
}

export async function importFile(file: File): Promise<Imported> {
  const ext = file.name.split('.').pop()!.toLowerCase(), bytes = await file.arrayBuffer();
  if (ext === 'dxf') {
    if (new TextDecoder().decode(bytes.slice(0, 18)) === 'AutoCAD Binary DXF') throw new Error('binary');
    return { kind: 'plan', ...await readDxf(new TextDecoder().decode(bytes)) };
  }
  if (ext === 'dwg') {
    const { convertDwgToDxf } = await import('dwgdxf');
    const r = await convertDwgToDxf(bytes, { failsafe: true, wasmBase: `${location.origin}${__DWG__}` });
    return { kind: 'plan', ...await readDxf(new TextDecoder().decode(r.dxf)), note: r.skippedRecords ? tr('有 {a} 個物件讀不出來，已略過。', { a: r.skippedRecords }) : undefined };
  }
  if (ext === 'skp') {
    const { buildScene, toGLB } = await import('openskp');
    const out = toGLB(buildScene(new Uint8Array(bytes)));
    return { kind: 'model', ext: 'glb', bytes: out.slice().buffer as ArrayBuffer };
  }
  if (['glb', 'gltf', 'obj', 'stl', 'dae'].includes(ext)) return { kind: 'model', ext, bytes };
  throw new Error('type');
}

export function importError(e: unknown, name: string): string {
  const m = (e as Error)?.message;
  if (m === 'type') return tr('不支援這種檔案。可以開 DXF、DWG、SKP、GLB、OBJ、STL、DAE。');
  if (m === 'binary') return tr('這是二進位 DXF，請在 CAD 裡另存成一般的（ASCII）DXF。');
  if (m === 'empty') return tr('檔案打得開，但裡面沒有可顯示的線條。');
  if (/\.skp$/i.test(name)) return tr('這個 SKP 檔讀不出來。請在 SketchUp 匯出成 DAE 或 GLB 再開啟。');
  if (/\.dwg$/i.test(name)) return tr('這個 DWG 檔讀不出來。請在 CAD 另存成 DXF 再開啟。');
  return tr('這個檔案讀不出來，可能已損壞或格式不同。');
}
