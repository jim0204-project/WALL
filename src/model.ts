import { tr } from './core/i18n';
import * as THREE from 'three';
import type { Plan, Pt } from './core/types';
import type { UnderData } from './core/trace';
import { computeShape, inside, polygonOf, type WallShape } from './core/shape';
import { sub, unit } from './core/geometry';
import { along, placeOpening, type Placed } from './core/openings';
import { partPolygon, partsOf, type Mat } from './core/furniture';
import { beamPolygon, bounds, columnPolygon } from './render';
import { guessScale } from './importer';

export interface Built { group: THREE.Group; clip: THREE.Material[]; walls: THREE.Material[]; top: number; cx: number; cz: number; size: number; inside: Pt; look?: Pt; imported: boolean; roof?: THREE.Object3D }

/** 平面輪廓往上擠出：平面 (x, y) → 世界 (x, z)，高度為 y。單位公尺 */
function prism(ps: Pt[], bottom: number, height: number): THREE.BufferGeometry {
  const s = new THREE.Shape(ps.map(p => new THREE.Vector2(p.x / 1000, p.y / 1000)));
  const g = new THREE.ExtrudeGeometry(s, { depth: height / 1000, bevelEnabled: false });
  g.rotateX(Math.PI / 2);
  g.translate(0, (bottom + height) / 1000, 0);
  return g;
}

/** 把有門窗的牆切成：開口之間的實牆、窗台、門窗上方 */
export function wallPieces(w: WallShape, placed: Placed[]): { ps: Pt[]; bottom: number; height: number }[] {
  const H = w.wall.height;
  if (!placed.length) return [{ ps: polygonOf(w), bottom: 0, height: H }];
  const t = w.wall.thickness / 2, list = [...placed].sort((a, b) => a.s1 - b.s1), out: ReturnType<typeof wallPieces> = [];
  const P = list[0], quad = (a: number, b: number) => [along(P, a, t), along(P, b, t), along(P, b, -t), along(P, a, -t)];
  let s = 0;
  for (const o of list) {
    const s1 = Math.max(s, o.s1), s2 = Math.max(s1, o.s2);
    if (s2 - s1 < 1) continue;
    if (s === 0) { if (s1 > 1) out.push({ ps: [w.a, w.la, along(P, s1, t), along(P, s1, -t), w.ra], bottom: 0, height: H }); }
    else if (s1 - s > 1) out.push({ ps: quad(s, s1), bottom: 0, height: H });
    const sill = Math.min(H, o.o.sill), head = Math.min(H, o.o.sill + o.o.height);
    if (sill > 1) out.push({ ps: quad(s1, s2), bottom: 0, height: sill });
    if (H - head > 1) out.push({ ps: quad(s1, s2), bottom: head, height: H - head });
    s = s2;
  }
  if (P.len - s > 1) out.push({ ps: [w.b, w.rb, along(P, s, -t), along(P, s, t), w.lb], bottom: 0, height: H });
  return out;
}

const MATS: Record<Exclude<Mat, 'glass'>, string> = {
  fabric: '#7f95a8', cushion: '#a9bac7', linen: '#f3eee4', wood: '#a87b4f', dark: '#33373d', white: '#fbfbf9', metal: '#b9bfc6', water: '#a8d3e6', green: '#5c9156',
};

export function buildPlan(plan: Plan): Built {
  const shape = computeShape(plan), group = new THREE.Group();
  const make = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide });
  const wall = make('#f4f1ea'), column = make('#9fb4d8'), beam = make('#f0b429'), floor = make('#c9a87c');
  const glass = new THREE.MeshStandardMaterial({ color: '#9fd4ee', transparent: true, opacity: 0.4, side: THREE.DoubleSide });
  const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g, m);
    o.name = name;
    o.castShadow = o.receiveShadow = m !== glass;
    group.add(o);
  };
  const placed = plan.openings.map(o => placeOpening(plan, o)).filter(p => p !== null);
  let top = 1000;
  for (const w of shape.walls) {
    for (const p of wallPieces(w, placed.filter(k => k.wall.id === w.wall.id))) add('wall', prism(p.ps, p.bottom, p.height), wall);
    top = Math.max(top, w.wall.height);
  }
  for (const p of placed) if (p.o.kind === 'window') {
    add('window', prism([along(p, p.s1, 15), along(p, p.s2, 15), along(p, p.s2, -15), along(p, p.s1, -15)], p.o.sill, Math.max(1, Math.min(p.o.height, p.wall.height - p.o.sill))), glass);
  }
  const h = Math.min(...plan.walls.map(w => w.height));
  for (const f of shape.fillers) add('joint', prism(f, 0, h), wall);
  for (const c of plan.columns) {
    const ps = c.shape === 'round'
      ? Array.from({ length: 32 }, (_, i) => ({ x: c.x + Math.cos(i * Math.PI / 16) * c.w / 2, y: c.y + Math.sin(i * Math.PI / 16) * c.w / 2 }))
      : columnPolygon(c);
    add('column', prism(ps, 0, c.height), column);
    top = Math.max(top, c.height);
  }
  for (const b of plan.beams) { add('beam', prism(beamPolygon(b), b.bottom, b.depth), beam); top = Math.max(top, b.bottom + b.depth); }
  for (const r of shape.rooms) add('floor', prism(r.points, -100, 100), floor);
  const mats = {} as Record<keyof typeof MATS, THREE.Material>;
  for (const k of Object.keys(MATS) as (keyof typeof MATS)[]) mats[k] = make(MATS[k]);
  for (const f of plan.furniture) for (const p of partsOf(f)) {
    add('furniture', prism(partPolygon(f, p), p.z, p.h), p.mat === 'glass' ? glass : mats[p.mat]);
    top = Math.max(top, p.z + p.h);
  }
  // 看不見但會擋光的屋頂：陽光只從窗戶進來。連牆頂一起蓋，接縫才不會漏光
  const roof = new THREE.Group(), hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  const wallTop = Math.max(0, ...plan.walls.map(w => w.height));
  if (shape.rooms.length) for (const ps of [...shape.rooms.map(r => r.points), ...shape.walls.map(polygonOf), ...shape.fillers]) {
    const o = new THREE.Mesh(prism(ps, wallTop, 60), hidden);
    o.castShadow = true;
    roof.add(o);
  }
  const b = bounds(plan)!, room = [...shape.rooms].sort((p, q) => q.net - p.net)[0];
  // 室內視角：站在最大的房間裡，退到窗戶對面，面向最寬的窗
  let eye = room?.at, look: Pt | undefined;
  if (room) {
    const win = placed.filter(p => p.o.kind === 'window').sort((p, q) => q.o.width - p.o.width).map(p => {
      const m = (p.s1 + p.s2) / 2, t = p.wall.thickness / 2;
      return { at: along(p, m), ok: [t + 50, -t - 50].some(k => inside(along(p, m, k), room.points)) };
    }).find(p => p.ok);
    if (win) {
      look = win.at;
      const d = unit(sub(room.at, look)), back = (k: number) => ({ x: room.at.x + d.x * k, y: room.at.y + d.y * k });
      let k = 0;
      while (k < 8000 && inside(back(k + 500), room.points)) k += 100;
      eye = back(k);
    }
  }
  const cx = (b[0] + b[2]) / 2000, cz = (b[1] + b[3]) / 2000;
  return {
    group, clip: [wall, column, beam, glass, ...Object.values(mats)], walls: [wall], top: top / 1000, cx, cz, size: Math.max(3, Math.hypot(b[2] - b[0], b[3] - b[1]) / 1000),
    inside: eye ? { x: eye.x / 1000, y: eye.y / 1000 } : { x: cx, y: cz }, look: look && { x: look.x / 1000, y: look.y / 1000 }, imported: false, roof,
  };
}

export async function buildModel(ext: string, bytes: ArrayBuffer): Promise<Built> {
  let obj: THREE.Object3D;
  if (ext === 'glb' || ext === 'gltf') obj = (await new (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader().parseAsync(bytes, '')).scene;
  else if (ext === 'dae') {
    const r = new (await import('three/addons/loaders/ColladaLoader.js')).ColladaLoader().parse(new TextDecoder().decode(bytes), '');
    if (!r?.scene) throw new Error('empty');
    obj = r.scene;
  } else if (ext === 'obj') obj = new (await import('three/addons/loaders/OBJLoader.js')).OBJLoader().parse(new TextDecoder().decode(bytes));
  else {
    obj = new THREE.Mesh(new (await import('three/addons/loaders/STLLoader.js')).STLLoader().parse(bytes), new THREE.MeshStandardMaterial({ color: '#e8e3d8' }));
    obj.rotation.x = -Math.PI / 2; // STL 慣例是 Z 軸朝上
  }
  const group = new THREE.Group();
  group.add(obj);
  const mats = new Set<THREE.Material>();
  let meshes = 0;
  group.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    meshes++;
    if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals();
    m.castShadow = m.receiveShadow = true;
    for (const k of [m.material].flat()) { k.side = THREE.DoubleSide; mats.add(k); }
  });
  if (!meshes) throw new Error('empty');
  let box = new THREE.Box3().setFromObject(group), s = box.getSize(new THREE.Vector3());
  // OBJ 與 STL 不記錄單位：依大小猜，並換成公尺
  if (ext === 'obj' || ext === 'stl') { group.scale.setScalar(guessScale(Math.max(s.x, s.y, s.z)) / 1000); box = new THREE.Box3().setFromObject(group); s = box.getSize(new THREE.Vector3()); }
  group.position.y -= box.min.y;
  const c = box.getCenter(new THREE.Vector3());
  group.position.x -= c.x; group.position.z -= c.z;
  group.updateMatrixWorld(true);
  return { group, clip: [...mats], walls: [...mats], top: Math.max(0.01, s.y), cx: 0, cz: 0, size: Math.max(0.5, Math.hypot(s.x, s.z)), inside: { x: 0, y: 0 }, imported: true };
}

/** 在指定高度水平剖切模型，得到可當底圖的線條（公釐） */
export function slice(b: Built, y: number): UnderData | null {
  const segs: number[][] = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  b.group.updateMatrixWorld(true);
  b.group.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.matrixWorld);
      const hit: number[] = [];
      for (let k = 0; k < 3; k++) {
        const p = v[k], q = v[(k + 1) % 3];
        if ((p.y < y) === (q.y < y)) continue;
        const t = (y - p.y) / (q.y - p.y);
        hit.push((p.x + (q.x - p.x) * t) * 1000, (p.z + (q.z - p.z) * t) * 1000);
      }
      if (hit.length === 4 && Math.hypot(hit[0] - hit[2], hit[1] - hit[3]) > 0.5) segs.push(hit);
    }
  });
  if (!segs.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of segs) for (let i = 0; i < 4; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
  return { layers: [tr('剖面')], lines: segs.map(s => ({ layer: 0, pts: [s[0] - x0, s[1] - y0, s[2] - x0, s[3] - y0] })), w: x1 - x0, h: y1 - y0 };
}
