import type { Furniture, Plan, Pt } from './types';
import { dist, dot, project, sub, uid, unit } from './geometry';
import { inside, polygonOf, type WallShape } from './shape';

export type Mat = 'fabric' | 'cushion' | 'linen' | 'wood' | 'dark' | 'white' | 'metal' | 'water' | 'green' | 'glass';
/** 傢俱的一個方塊（或橢圓柱）。平面座標以傢俱中心為原點，背面朝 -y */
export interface Part { x: number; y: number; w: number; d: number; z: number; h: number; mat: Mat; r: number; round: boolean }

type Group = '客廳' | '餐廚' | '臥室' | '書房' | '衛浴';
export const GROUPS: Group[] = ['客廳', '餐廚', '臥室', '書房', '衛浴'];
type Box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat: Mat, r?: number | 'round') => void;
interface Item {
  group: Group; name: string; w: number; d: number; h: number;
  /** 圖形不易辨認的，在平面圖上標出名稱 */
  tag?: boolean;
  /** 圓形：只有直徑 */
  circle?: boolean;
  /** 左右不對稱，可以對調 */
  handed?: boolean;
  wLabel?: string; hLabel?: string;
  /** 座標從左後角算起，x 向右、y 向前、z 向上 */
  make: (b: Box, w: number, d: number, h: number) => void;
}

const legs = (b: Box, w: number, d: number, top: number, t: number, mat: Mat, inset = 0) => {
  for (const x of [inset, w - inset - t]) for (const y of [inset, d - inset - t]) b(x, y, x + t, y + t, 0, top, mat);
};
const doors = (b: Box, w: number, y0: number, y1: number, z0: number, z1: number, n: number, mat: Mat) => {
  for (let i = 0; i < n; i++) b((w * i) / n + 4, y0, (w * (i + 1)) / n - 4, y1, z0, z1, mat);
};

/** 扶手、椅背厚度固定，總寬改變時只有座墊跟著變 */
const sofa = (seats: number): Item['make'] => (b, w, d, h) => {
  const arm = Math.min(160, w * 0.17), back = Math.min(220, d * 0.28), seat = h * 0.52, sw = (w - arm * 2) / seats;
  b(arm, back, w - arm, d, 60, seat * 0.6, 'fabric');
  for (let i = 0; i < seats; i++) b(arm + i * sw, back, arm + (i + 1) * sw, d, seat * 0.6, seat, 'cushion', 50);
  b(0, 0, arm, d, 60, h * 0.74, 'fabric', 40);
  b(w - arm, 0, w, d, 60, h * 0.74, 'fabric', 40);
  b(arm, 0, w - arm, back, 60, h, 'fabric', 40);
};
const bed = (pillows: number): Item['make'] => (b, w, d, h) => {
  const head = Math.min(60, d * 0.05), top = h * 0.5, pw = Math.min(700, (w * 0.86) / pillows), gap = (w - pw * pillows) / (pillows + 1);
  b(0, 0, w, head, 0, h, 'wood');
  b(0, head, w, d, 0, h * 0.25, 'wood');
  b(15, head, w - 15, d - 15, h * 0.25, top, 'linen', 50);
  for (let i = 0; i < pillows; i++) b(gap + i * (pw + gap), head + 60, gap + i * (pw + gap) + pw, head + 60 + Math.min(400, d * 0.2), top, top + 90, 'white', 70);
  b(5, d * 0.36, w - 5, d - 5, h * 0.25 + 40, top + 30, 'fabric', 40);
};
const cabinet = (n: number, mat: Mat = 'wood', door: Mat = 'cushion'): Item['make'] => (b, w, d, h) => {
  b(0, 0, w, d - 22, 0, h, mat);
  doors(b, w, d - 22, d, 60, h - 6, Math.max(1, Math.round(w / n)), door);
};
const table = (top: number, leg: number): Item['make'] => (b, w, d, h) => {
  legs(b, w, d, h - top, leg, 'wood', 30);
  b(0, 0, w, d, h - top, h, 'wood', 20);
};
const counter: Item['make'] = (b, w, d, h) => {
  b(0, 0, w, d - 40, 0, h - 40, 'white');
  doors(b, w, d - 40, d - 20, 90, h - 50, Math.max(1, Math.round(w / 450)), 'cushion');
  b(0, 0, w, d, h - 40, h, 'metal');
};

export const CATALOG = {
  sofa1: { group: '客廳', name: '單人沙發', w: 900, d: 850, h: 850, wLabel: '總寬（含扶手）', make: sofa(1) },
  sofa2: { group: '客廳', name: '雙人沙發', w: 1600, d: 880, h: 850, wLabel: '總寬（含扶手）', make: sofa(2) },
  sofa3: { group: '客廳', name: '三人沙發', w: 2100, d: 900, h: 850, wLabel: '總寬（含扶手）', make: sofa(3) },
  sofaL: {
    group: '客廳', name: 'L 型沙發', w: 2700, d: 1650, h: 850, handed: true, wLabel: '總寬（含扶手）', make: (b, w, d, h) => {
      const arm = Math.min(160, w * 0.1), main = Math.min(920, d * 0.7), back = Math.min(220, main * 0.28), cw = Math.min(950, w * 0.4), seat = h * 0.52, x = w - cw, m = (arm + x) / 2;
      b(arm, back, x, main, 60, seat * 0.6, 'fabric');
      b(x, back, w - arm, d, 60, seat * 0.6, 'fabric');
      b(arm, back, m, main, seat * 0.6, seat, 'cushion', 50);
      b(m, back, x, main, seat * 0.6, seat, 'cushion', 50);
      b(x, back, w - arm, d, seat * 0.6, seat, 'cushion', 50);
      b(0, 0, arm, main, 60, h * 0.74, 'fabric', 40);
      b(w - arm, 0, w, d, 60, h * 0.74, 'fabric', 40);
      b(arm, 0, w - arm, back, 60, h, 'fabric', 40);
    },
  },
  coffee: { group: '客廳', name: '茶几', w: 1100, d: 600, h: 420, tag: true, make: table(40, 50) },
  tv: {
    group: '客廳', name: '電視櫃', w: 1800, d: 400, h: 450, hLabel: '櫃高', make: (b, w, d, h) => {
      cabinet(600)(b, w, d, h);
      const t = Math.min(1250, w * 0.8), x = (w - t) / 2, y = d * 0.4;
      b(w / 2 - 150, y - 70, w / 2 + 150, y + 90, h, h + 15, 'dark');
      b(w / 2 - 30, y, w / 2 + 30, y + 20, h + 15, h + 80, 'dark');
      b(x, y, x + t, y + 40, h + 80, h + 80 + t * 0.57, 'dark');
    },
  },
  shelf: { group: '客廳', name: '收納櫃', w: 900, d: 350, h: 1000, tag: true, make: cabinet(450) },
  plant: {
    group: '客廳', name: '盆栽', w: 450, d: 450, h: 1300, circle: true, make: (b, w, d, h) => {
      const p = Math.min(350, h * 0.3), q = (k: number, z0: number, z1: number, dx: number, dy: number) =>
        b(w * (0.5 - k / 2 + dx), d * (0.5 - k / 2 + dy), w * (0.5 + k / 2 + dx), d * (0.5 + k / 2 + dy), z0, z1, 'green', 'round');
      b(w * 0.2, d * 0.2, w * 0.8, d * 0.8, 0, p, 'white', 'round');
      b(w * 0.46, d * 0.46, w * 0.54, d * 0.54, p, h * 0.6, 'wood', 'round');
      q(1, h * 0.5, h * 0.7, 0, 0); q(0.76, h * 0.7, h * 0.88, 0.05, -0.04); q(0.44, h * 0.88, h, -0.04, 0.05);
    },
  },

  table: { group: '餐廚', name: '方餐桌', w: 1400, d: 800, h: 750, tag: true, make: table(40, 60) },
  roundTable: {
    group: '餐廚', name: '圓餐桌', w: 1200, d: 1200, h: 750, tag: true, circle: true, make: (b, w, d, h) => {
      b(w * 0.25, d * 0.25, w * 0.75, d * 0.75, 0, 30, 'wood', 'round');
      b(w * 0.45, d * 0.45, w * 0.55, d * 0.55, 30, h - 40, 'wood', 'round');
      b(0, 0, w, d, h - 40, h, 'wood', 'round');
    },
  },
  chair: {
    group: '餐廚', name: '餐椅', w: 450, d: 500, h: 850, make: (b, w, d, h) => {
      const s = h * 0.53;
      legs(b, w, d, s - 40, 35, 'wood');
      b(0, 0, w, d, s - 40, s, 'cushion', 40);
      b(0, 0, w, 40, s, h, 'wood', 10);
    },
  },
  counter: { group: '餐廚', name: '流理台', w: 1200, d: 600, h: 850, tag: true, make: counter },
  sink: {
    group: '餐廚', name: '水槽', w: 800, d: 600, h: 850, make: (b, w, d, h) => {
      counter(b, w, d, h);
      b(w * 0.12, d * 0.22, w * 0.88, d * 0.86, h, h + 3, 'dark', 40);
      b(w * 0.15, d * 0.26, w * 0.85, d * 0.82, h + 3, h + 5, 'water', 30);
      b(w / 2 - 15, d * 0.08, w / 2 + 15, d * 0.13, h, h + 250, 'metal');
      b(w / 2 - 12, d * 0.13, w / 2 + 12, d * 0.42, h + 225, h + 250, 'metal');
    },
  },
  stove: {
    group: '餐廚', name: '瓦斯爐', w: 750, d: 600, h: 850, make: (b, w, d, h) => {
      counter(b, w, d, h);
      b(w * 0.05, d * 0.12, w * 0.95, d * 0.88, h, h + 12, 'dark', 20);
      const r = Math.min(w * 0.19, d * 0.25);
      for (const x of [w * 0.28, w * 0.72]) {
        b(x - r, d / 2 - r, x + r, d / 2 + r, h + 12, h + 35, 'metal', 'round');
        b(x - r * 0.5, d / 2 - r * 0.5, x + r * 0.5, d / 2 + r * 0.5, h + 35, h + 42, 'dark', 'round');
      }
    },
  },
  fridge: {
    group: '餐廚', name: '冰箱', w: 700, d: 700, h: 1800, tag: true, make: (b, w, d, h) => {
      b(0, 0, w, d - 50, 0, h, 'metal');
      b(0, d - 50, w, d, 40, h * 0.62 - 5, 'white');
      b(0, d - 50, w, d, h * 0.62 + 5, h, 'white');
    },
  },

  bed1: { group: '臥室', name: '單人床', w: 1060, d: 1950, h: 950, hLabel: '床頭高', make: bed(1) },
  bed2: { group: '臥室', name: '雙人床', w: 1520, d: 1950, h: 950, hLabel: '床頭高', make: bed(2) },
  bed3: { group: '臥室', name: '加大雙人床', w: 1820, d: 1950, h: 950, hLabel: '床頭高', make: bed(2) },
  night: { group: '臥室', name: '床頭櫃', w: 450, d: 400, h: 500, make: cabinet(900) },
  wardrobe: { group: '臥室', name: '衣櫃', w: 1200, d: 600, h: 2100, tag: true, make: cabinet(600) },
  dresser: {
    group: '臥室', name: '化妝台', w: 900, d: 450, h: 750, tag: true, hLabel: '桌高', make: (b, w, d, h) => {
      table(120, 40)(b, w, d, h);
      b(w * 0.2, 0, w * 0.8, 25, h, h + 750, 'wood');
      b(w * 0.23, 25, w * 0.77, 30, h + 30, h + 720, 'water');
    },
  },

  desk: {
    group: '書房', name: '書桌', w: 1200, d: 600, h: 750, tag: true, make: (b, w, d, h) => {
      for (const x of [20, w - 50]) b(x, 20, x + 30, d - 20, 0, h - 30, 'wood');
      b(50, 20, w - 50, 40, h * 0.5, h - 30, 'wood');
      b(0, 0, w, d, h - 30, h, 'wood', 10);
    },
  },
  office: {
    group: '書房', name: '辦公椅', w: 620, d: 620, h: 1000, make: (b, w, d, h) => {
      const s = h * 0.46;
      b(w * 0.12, d * 0.12, w * 0.88, d * 0.88, 30, 70, 'dark', 'round');
      b(w * 0.46, d * 0.46, w * 0.54, d * 0.54, 70, s - 70, 'metal', 'round');
      b(w * 0.12, d * 0.1, w * 0.88, d, s - 70, s, 'cushion', 90);
      for (const x of [0, w * 0.9]) b(x, d * 0.3, x + w * 0.1, d * 0.8, s + 150, s + 185, 'dark', 15);
      for (const x of [w * 0.03, w * 0.93]) b(x, d * 0.5, x + w * 0.04, d * 0.6, s - 50, s + 150, 'dark');
      b(w * 0.14, 0, w * 0.86, d * 0.12, s, h, 'cushion', 30);
    },
  },
  books: {
    group: '書房', name: '書櫃', w: 800, d: 300, h: 1800, tag: true, make: (b, w, d, h) => {
      const n = Math.max(2, Math.round(h / 360)), t = 20;
      b(0, 0, w, 10, 0, h, 'wood');
      b(0, 10, t, d, 0, h, 'wood');
      b(w - t, 10, w, d, 0, h, 'wood');
      for (let i = 0; i <= n; i++) { const z = ((h - t) * i) / n; b(i === n ? 0 : t, 10, i === n ? w : w - t, i === n ? d : d - 5, z, z + t, 'wood'); }
    },
  },

  toilet: {
    group: '衛浴', name: '馬桶', w: 380, d: 700, h: 780, make: (b, w, d, h) => {
      b(w * 0.18, d * 0.25, w * 0.82, d * 0.85, 0, h * 0.4, 'white', 60);
      b(w * 0.02, d * 0.24, w * 0.98, d, h * 0.4, h * 0.53, 'white', 'round');
      b(w * 0.14, d * 0.33, w * 0.86, d * 0.93, h * 0.53, h * 0.53 + 6, 'water', 'round');
      b(0, 0, w, d * 0.27, h * 0.4, h, 'white', 30);
    },
  },
  basin: {
    group: '衛浴', name: '洗手台', w: 600, d: 480, h: 850, make: (b, w, d, h) => {
      cabinet(600)(b, w, d - 10, h - 100);
      b(0, 0, w, d, h - 100, h, 'white', 20);
      b(w * 0.14, d * 0.26, w * 0.86, d * 0.9, h, h + 4, 'water', 'round');
      b(w / 2 - 12, d * 0.08, w / 2 + 12, d * 0.4, h + 110, h + 135, 'metal');
      b(w / 2 - 12, d * 0.08, w / 2 + 12, d * 0.13, h, h + 110, 'metal');
    },
  },
  tub: {
    group: '衛浴', name: '浴缸', w: 1500, d: 700, h: 550, make: (b, w, d, h) => {
      b(0, 0, w, d, 0, h, 'white', 40);
      b(70, 70, w - 70, d - 70, h, h + 4, 'water', 200);
      b(30, d / 2 - 15, 130, d / 2 + 15, h + 4, h + 100, 'metal');
    },
  },
  shower: {
    group: '衛浴', name: '淋浴間', w: 900, d: 900, h: 2000, tag: true, handed: true, make: (b, w, d, h) => {
      b(0, 0, w, d, 0, 60, 'white');
      b(0, d - 12, w, d, 60, h, 'glass');
      b(w - 12, 0, w, d - 12, 60, h, 'glass');
      b(30, 30, 55, 55, 60, h, 'metal', 'round');
      b(30, 55, 55, 220, h - 40, h - 15, 'metal');
      b(5, 160, 205, 360, h - 55, h - 40, 'metal', 'round');
    },
  },
  washer: {
    group: '衛浴', name: '洗衣機', w: 600, d: 600, h: 1000, tag: true, make: (b, w, d, h) => {
      b(0, 0, w, d, 0, h, 'white', 30);
      b(w * 0.08, d * 0.04, w * 0.92, d * 0.18, h, h + 40, 'metal', 10);
      b(w * 0.14, d * 0.24, w * 0.86, d * 0.94, h, h + 12, 'dark', 60);
    },
  },
} satisfies Record<string, Item>;

export type FurnitureKind = keyof typeof CATALOG;
export const KINDS = Object.keys(CATALOG) as FurnitureKind[];
export const itemOf = (kind: string): Item | undefined => (Object.hasOwn(CATALOG, kind) ? (CATALOG as Record<string, Item>)[kind] : undefined);

/** 組成傢俱的方塊，由低到高排列（平面圖依序疊上去） */
export function partsOf(f: Pick<Furniture, 'kind' | 'w' | 'd' | 'h' | 'flip'>): Part[] {
  const out: Part[] = [];
  itemOf(f.kind)?.make((x0, y0, x1, y1, z0, z1, mat, r = 0) => {
    // 尺寸調得很小時，有些細部會放不下，直接略過
    if (x1 - x0 < 1 || y1 - y0 < 1 || z1 - z0 < 1) return;
    const x = (x0 + x1 - f.w) / 2;
    out.push({ x: f.flip ? -x : x, y: (y0 + y1 - f.d) / 2, w: x1 - x0, d: y1 - y0, z: z0, h: z1 - z0, mat, r: r === 'round' ? 0 : Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2), round: r === 'round' });
  }, f.w, f.d, f.h);
  return out.sort((a, b) => a.z + a.h - b.z - b.h);
}

const place = (f: Pick<Furniture, 'x' | 'y' | 'rot'>) => {
  const r = f.rot * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  return (x: number, y: number): Pt => ({ x: f.x + x * cos - y * sin, y: f.y + x * sin + y * cos });
};
export function partPolygon(f: Pick<Furniture, 'x' | 'y' | 'rot'>, p: Part): Pt[] {
  const at = place(f);
  if (p.round) return Array.from({ length: 28 }, (_, i) => at(p.x + Math.cos(i * Math.PI / 14) * p.w / 2, p.y + Math.sin(i * Math.PI / 14) * p.d / 2));
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  if (!p.r) return corners.map(([i, j]) => at(p.x + i * p.w / 2, p.y + j * p.d / 2));
  return corners.flatMap(([i, j], k) => [0, 1, 2, 3].map(n => {
    const a = (k + n / 3) * Math.PI / 2;
    return at(p.x + i * (p.w / 2 - p.r) + Math.cos(a) * p.r, p.y + j * (p.d / 2 - p.r) + Math.sin(a) * p.r);
  }));
}
export function furniturePolygon(f: Furniture): Pt[] {
  const at = place(f);
  return [at(-f.w / 2, -f.d / 2), at(f.w / 2, -f.d / 2), at(f.w / 2, f.d / 2), at(-f.w / 2, f.d / 2)];
}

export const newFurniture = (kind: FurnitureKind, at: Pt): Furniture => {
  const { w, d, h } = CATALOG[kind];
  return { id: uid(), kind, x: Math.round(at.x), y: Math.round(at.y), w, d, h, rot: 0 };
};

/** 牆的兩個表面，n 指向牆外 */
const faces = (walls: WallShape[]) => walls.flatMap(w => [[w.la, w.lb, w.a], [w.ra, w.rb, w.a]].map(([p, q, mid]) => {
  const u = unit(sub(q, p)), n = { x: -u.y, y: u.x };
  return { p, q, n: dot(sub(mid, p), n) > 0 ? { x: -n.x, y: -n.y } : n };
})).filter(f => dist(f.p, f.q) > 1);

/** 拖曳時貼齊平行的牆面與其他傢俱的邊 */
export function snapFurniture(plan: Plan, walls: WallShape[], f: Furniture, tol: number): Pt {
  const r = f.rot * Math.PI / 180, u = { x: Math.cos(r), y: Math.sin(r) }, v = { x: -u.y, y: u.x };
  const edges: { p: Pt; q: Pt; n?: Pt }[] = [...faces(walls), ...plan.furniture.filter(k => k.id !== f.id).flatMap(k => {
    const ps = furniturePolygon(k);
    return ps.map((p, i) => ({ p, q: ps[(i + 1) % 4] }));
  })];
  const shift = (along: Pt, across: Pt, half: number, side: number) => {
    let best = Infinity;
    for (const e of edges) {
      if (Math.abs(dot(unit(sub(e.q, e.p)), across)) > 0.01) continue; // 不平行
      const a = dot(sub(e.p, f), along), b = dot(sub(e.q, f), along);
      if (Math.max(a, b) < -half - tol || Math.min(a, b) > half + tol) continue; // 沒有相鄰
      const s = dot(sub(e.p, f), across);
      if (e.n && dot(e.n, across) * s > 0) continue; // 在牆的背面
      for (const c of e.n ? [s - Math.sign(s) * side] : [s - side, s + side]) if (Math.abs(c) < Math.abs(best)) best = c;
    }
    return Math.abs(best) <= tol ? best : 0;
  };
  const dv = shift(u, v, f.w / 2, f.d / 2), du = shift(v, u, f.d / 2, f.w / 2);
  return { x: f.x + u.x * du + v.x * dv, y: f.y + u.y * du + v.y * dv };
}

/** 改尺寸：貼著牆的那一側不動；都沒貼牆時，寬度從中心、深度從背面起算 */
export function resizeFurniture(walls: WallShape[], f: Furniture, size: { w?: number; d?: number }): Furniture {
  const at = place(f), solid = (x: number, y: number) => walls.some(w => inside(at(x, y), polygonOf(w)));
  const w = size.w ?? f.w, d = size.d ?? f.d, round = itemOf(f.kind)?.circle;
  /** 固定哪一側：-1、1，或 0 為中心 */
  const keep = (lo: boolean, hi: boolean, other: number) => (lo ? -1 : hi ? 1 : other);
  const kx = keep(solid(-f.w / 2 - 5, 0), solid(f.w / 2 + 5, 0), 0);
  const ky = keep(solid(0, -f.d / 2 - 5), solid(0, f.d / 2 + 5), round ? 0 : -1);
  return { ...f, w, d, ...at(kx * (f.w - w) / 2, ky * (f.d - d) / 2) };
}

/** 轉成背面貼著最近的牆面 */
export function againstWall(walls: WallShape[], f: Furniture): Furniture | null {
  const best = faces(walls).filter(e => dot(sub(f, e.p), e.n) > 0).map(e => ({ e, d: project(f, e.p, e.q).d })).sort((a, b) => a.d - b.d)[0];
  if (!best) return null;
  const { p, q, n } = best.e, u = unit(sub(q, p)), len = dist(p, q), t = dot(sub(f, p), u);
  const s = len <= f.w ? len / 2 : Math.min(len - f.w / 2, Math.max(f.w / 2, t));
  const rot = Math.atan2(-n.x, n.y) * 180 / Math.PI;
  return { ...f, x: p.x + u.x * s + n.x * f.d / 2, y: p.y + u.y * s + n.y * f.d / 2, rot: Number(((rot + 360) % 360).toFixed(3)) };
}
