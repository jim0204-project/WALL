import type { Pt } from './types';
import { makeStair, type StairKind } from './stairs';

export type Mat = 'fabric' | 'cushion' | 'linen' | 'wood' | 'dark' | 'white' | 'metal' | 'water' | 'green' | 'glass' | 'stone' | 'felt' | 'clay';
export type Group = '樓梯' | '客廳' | '餐廚' | '臥室' | '兒童' | '書房' | '衛浴' | '家電' | '休閒' | '戶外';
export const GROUPS: Group[] = ['客廳', '餐廚', '臥室', '兒童', '書房', '衛浴', '家電', '休閒', '戶外', '樓梯'];

/** tilt：頂面與底面每公釐升高多少；hide：平面圖上不畫（被上面的零件蓋住，或太細） */
export interface Look { tilt?: Pt; hide?: boolean }
/** 座標從左後角算起，x 向右、y 向前、z 向上 */
export interface Box {
  (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, mat: Mat, r?: number | 'round'): void;
  poly(ps: Pt[], z0: number, z1: number, mat: Mat, look?: Look): void;
  disc(cx: number, cy: number, r: number, z0: number, z1: number, mat: Mat): void;
}
export interface Item {
  group: Group; name: string; w: number; d: number; h: number;
  /** 掛在牆上或放在檯面上的：預設離地高 */
  z?: number;
  /** 圖形不易辨認的，在平面圖上標出名稱 */
  tag?: boolean;
  /** 圓形：只有直徑 */
  circle?: boolean;
  /** 圓形但有方向，可以旋轉 */
  spin?: boolean;
  /** 左右不對稱，可以對調 */
  handed?: boolean;
  /** 外框裡有一大塊是空的：點空的地方不算點到它 */
  hollow?: boolean;
  /** 通往上一層：上一層的樓板會開口 */
  climb?: boolean;
  stair?: StairKind;
  wLabel?: string; hLabel?: string;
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

/** 在 (cx, cy) 放一件轉了 deg 度的小東西，座標仍從它自己的左後角算起 */
function turned(b: Box, cx: number, cy: number, deg: number, w: number, d: number): Box {
  const cos = Math.cos(deg * Math.PI / 180), sin = Math.sin(deg * Math.PI / 180);
  const at = (x: number, y: number): Pt => ({ x: cx + (x - w / 2) * cos - (y - d / 2) * sin, y: cy + (x - w / 2) * sin + (y - d / 2) * cos });
  const t = ((x0, y0, x1, y1, z0, z1, mat, r) => {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    b.poly(r === 'round' ? Array.from({ length: 20 }, (_, i) => at(mx + Math.cos(i * Math.PI / 10) * (x1 - x0) / 2, my + Math.sin(i * Math.PI / 10) * (y1 - y0) / 2))
      : [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], z0, z1, mat);
  }) as Box;
  t.poly = (ps, z0, z1, mat, look) => b.poly(ps.map(p => at(p.x, p.y)), z0, z1, mat, look);
  t.disc = (x, y, r, z0, z1, mat) => { const p = at(x, y); b.disc(p.x, p.y, r, z0, z1, mat); };
  return t;
}
const chairParts: Item['make'] = (b, w, d, h) => {
  const s = h * 0.53;
  legs(b, w, d, s - 40, Math.min(35, w / 5), 'wood');
  b(0, 0, w, d, s - 40, s, 'cushion');
  b(0, 0, w, Math.min(40, d / 5), s, h, 'wood');
};
/** 餐桌組：桌子在中間，椅子塞進桌下一截。side 為前後各幾張，ends 為左右各幾張 */
const diningSet = (side: number, ends: number): Item['make'] => (b, w, d, h) => {
  const cd = Math.min(460, d * 0.27), cw = Math.min(430, w / (side + ends * 0.8) * 0.72), out = cd * 0.66, ex = ends ? out : 0;
  const tw = w - ex * 2, chair = (x: number, y: number, deg: number) => chairParts(turned(b, x, y, deg, cw, cd), cw, cd, h * 1.13);
  for (let i = 0; i < side; i++) { const x = ex + tw * (i + 0.5) / side; chair(x, cd / 2, 0); chair(x, d - cd / 2, 180); }
  for (let i = 0; i < ends; i++) { const y = out + (d - out * 2) * (i + 0.5) / ends; chair(cd / 2, y, 270); chair(w - cd / 2, y, 90); }
  const t = turned(b, w / 2, d / 2, 0, tw, d - out * 2);
  table(40, Math.min(60, tw / 12))(t, tw, d - out * 2, h);
};
const roundSet = (n: number): Item['make'] => (b, w, d, h) => {
  const R = Math.min(w, d) / 2, cd = R * 0.42, cw = Math.min(R * 0.5, Math.PI * 1.15 * R / n), r = R - cd * 0.68;
  for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n - Math.PI / 2, k = R * 0.985 - cd / 2; chairParts(turned(b, w / 2 + Math.cos(a) * k, d / 2 + Math.sin(a) * k, a * 180 / Math.PI + 90, cw * 0.9, cd), cw * 0.9, cd, h * 1.13); }
  b.disc(w / 2, d / 2, r * 0.45, 0, 30, 'wood');
  b.disc(w / 2, d / 2, r * 0.12, 30, h - 40, 'wood');
  b.disc(w / 2, d / 2, r, h - 40, h, 'wood');
  if (n > 7) b.disc(w / 2, d / 2, r * 0.55, h, h + 25, 'glass');
};
/** 家電外殼：本體、正面的門與把手 */
const machine = (body: Mat, face: Mat, round = false): Item['make'] => (b, w, d, h) => {
  const t = Math.min(30, d * 0.06);
  b(0, 0, w, d - t, 0, h, body, 20);
  b(w * 0.04, d - t + 4, w * 0.96, d, h * 0.06, h * 0.84, face);
  b(w * 0.04, d - t, w * 0.96, d, h * 0.86, h * 0.97, 'dark');
  if (round) b(w * 0.14, d * 0.2, w * 0.86, d * 0.86, h, h + 2, body, 'round');
};
/** 幾層平的層板加四支腳 */
const rack = (n: number, mat: Mat = 'metal'): Item['make'] => (b, w, d, h) => {
  const t = Math.min(25, w / 12);
  legs(b, w, d, h, t, mat);
  for (let i = 0; i < n; i++) { const z = h * (i + 0.4) / n; b(t, t / 2, w - t, d - t / 2, z, z + 20, 'wood'); }
  b(0, 0, w, d, h - 20, h, 'wood');
};
/** 掛在牆上的薄片：外框加面 */
const panel = (frame: Mat, face: Mat): Item['make'] => (b, w, d, h) => {
  b(0, 0, w, d * 0.7, 0, h, frame);
  b(w * 0.03, d * 0.7, w * 0.97, d, h * 0.04, h * 0.96, face);
};
/** 桌上的螢幕、鍵盤，從 y 往前放，深度 deep 以內 */
const screen = (b: Box, cx: number, y: number, z: number, w: number, deep: number) => {
  const k = Math.min(1, deep / 400);
  b(cx - w * 0.2, y, cx + w * 0.2, y + 150 * k, z, z + 12, 'dark');
  b(cx - 20, y + 50 * k, cx + 20, y + 70 * k, z + 12, z + 120, 'dark');
  b(cx - w / 2, y + 70 * k, cx + w / 2, y + 100 * k, z + 110, z + 110 + w * 0.58, 'dark');
  b(cx - w * 0.35, y + 260 * k, cx + w * 0.35, y + 380 * k, z, z + 18, 'metal');
};
const desk: Item['make'] = (b, w, d, h) => {
  for (const x of [20, w - 50]) b(x, 20, x + 30, d - 20, 0, h - 30, 'wood');
  b(50, 20, w - 50, 40, h * 0.5, h - 30, 'wood');
  b(0, 0, w, d, h - 30, h, 'wood');
};
/** 樹冠：幾層大小不同的圓 */
const crown = (b: Box, w: number, d: number, z0: number, z1: number) => {
  const q = (k: number, a: number, c: number, dx: number, dy: number) => b(w * (0.5 - k / 2 + dx), d * (0.5 - k / 2 + dy), w * (0.5 + k / 2 + dx), d * (0.5 + k / 2 + dy), z0 + (z1 - z0) * a, z0 + (z1 - z0) * c, 'green', 'round');
  q(1, 0.1, 0.55, 0, 0); q(0.74, 0.55, 0.8, 0.06, -0.05); q(0.42, 0.8, 1, -0.05, 0.05);
};
/** 直立的圓：左右一疊寬度不同的方塊湊出來，平面圖只畫最寬的一塊。along 為圓面的方向 */
const upright = (b: Box, cx: number, cy: number, t: number, r: number, z: number, mat: Mat, along: 'x' | 'y') => {
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * Math.PI / 2, k = i ? r * Math.cos(a) : r, [x, y] = along === 'x' ? [k, t / 2] : [t / 2, k];
    b.poly([{ x: cx - x, y: cy - y }, { x: cx + x, y: cy - y }, { x: cx + x, y: cy + y }, { x: cx - x, y: cy + y }], z - r * Math.sin(a), z + r * Math.sin(a), mat, { hide: i > 0 });
  }
};
const wheel = (b: Box, x: number, y: number, t: number, r: number) => upright(b, x, y, t, r, r, 'dark', 'y');
const car = (roof0: number, roof1: number): Item['make'] => (b, w, d, h) => {
  for (const x of [w * 0.1, w * 0.9]) for (const y of [d * 0.19, d * 0.81]) wheel(b, x, y, w * 0.12, Math.min(d * 0.075, h * 0.24));
  b(w * 0.03, 0, w * 0.97, d, h * 0.16, h * 0.58, 'metal', w * 0.2);
  b(0, d * 0.64, w, d * 0.68, h * 0.56, h * 0.66, 'dark');
  b(w * 0.08, d * roof0, w * 0.92, d * 0.72, h * 0.58, h * 0.9, 'dark', w * 0.12);
  b(w * 0.13, d * roof1, w * 0.87, d * 0.6, h * 0.9, h, 'metal', w * 0.12);
};
const STAIR = { group: '樓梯', h: 3000, climb: true, handed: true, hLabel: '樓高' } as const;
const stair = (stair: StairKind, w: number, d: number, more: Partial<Item> = {}): Omit<Item, 'name'> => ({
  ...STAIR, w, d, stair, ...more,
  make: (b, w, d, h) => makeStair(b, stair, { w, d, h }),
});

export const CATALOG = {
  sofa1: { group: '客廳', name: '單人沙發', w: 900, d: 850, h: 850, wLabel: '總寬（含扶手）', make: sofa(1) },
  sofa2: { group: '客廳', name: '雙人沙發', w: 1600, d: 880, h: 850, wLabel: '總寬（含扶手）', make: sofa(2) },
  sofa3: { group: '客廳', name: '三人沙發', w: 2100, d: 900, h: 850, wLabel: '總寬（含扶手）', make: sofa(3) },
  sofaL: {
    group: '客廳', name: 'L 型沙發', w: 2700, d: 1650, h: 850, handed: true, hollow: true, wLabel: '總寬（含扶手）', make: (b, w, d, h) => {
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
  sofa4: { group: '客廳', name: '四人沙發', w: 2700, d: 920, h: 850, wLabel: '總寬（含扶手）', make: sofa(4) },
  chaise: {
    group: '客廳', name: '貴妃椅', w: 800, d: 1700, h: 800, handed: true, make: (b, w, d, h) => {
      const s = h * 0.52, back = Math.min(200, d * 0.14), arm = Math.min(140, w * 0.2);
      b(0, back, w, d, 60, s * 0.6, 'fabric', 40);
      b(arm, back, w, d, s * 0.6, s, 'cushion', 60);
      b(0, back, arm, d * 0.55, s * 0.6, h * 0.74, 'fabric', 30);
      b(0, 0, w, back, 60, h, 'fabric', 40);
    },
  },
  lounge: {
    group: '客廳', name: '休閒單椅', w: 750, d: 800, h: 900, make: (b, w, d, h) => {
      const s = h * 0.45;
      legs(b, w, d, s * 0.7, 40, 'wood', 40);
      b(0, d * 0.12, w, d, s * 0.7, s, 'cushion', 120);
      b(0, 0, w, d * 0.22, s * 0.7, h, 'fabric', 80);
      for (const x of [0, w * 0.88]) b(x, d * 0.2, x + w * 0.12, d * 0.78, s, s * 1.4, 'wood', 30);
    },
  },
  sofabed: {
    group: '客廳', name: '沙發床', w: 1900, d: 1900, h: 800, wLabel: '總寬（含扶手）', make: (b, w, d, h) => {
      const arm = Math.min(140, w * 0.1), back = Math.min(220, d * 0.14), s = h * 0.5;
      b(0, 0, arm, d * 0.48, 60, h * 0.74, 'fabric', 40);
      b(w - arm, 0, w, d * 0.48, 60, h * 0.74, 'fabric', 40);
      b(arm, 0, w - arm, back, 60, h, 'fabric', 40);
      b(arm, back, w - arm, d, 150, s, 'linen', 30);
      b(arm, d * 0.45, w - arm, d * 0.455, s, s + 2, 'fabric');
      for (const x of [0, 1]) b(arm + 60 + x * (w - arm * 2) / 2, back + 30, arm + (x + 1) * (w - arm * 2) / 2 - 60, back + d * 0.19, s, s + 90, 'white', 60);
    },
  },
  ottoman: { group: '客廳', name: '腳凳', w: 600, d: 450, h: 420, make: (b, w, d, h) => { legs(b, w, d, h * 0.3, 40, 'wood', 30); b(0, 0, w, d, h * 0.3, h * 0.8, 'fabric', 50); b(15, 15, w - 15, d - 15, h * 0.8, h, 'cushion', 60); } },
  beanbag: { group: '客廳', name: '懶骨頭', w: 850, d: 850, h: 750, circle: true, make: (b, w, d, h) => { for (const [x, y, k, z0, z1] of [[0.5, 0.5, 0.94, 0, 0.1], [0.5, 0.5, 1, 0.1, 0.4], [0.5, 0.47, 0.92, 0.4, 0.55], [0.5, 0.42, 0.8, 0.55, 0.7], [0.5, 0.36, 0.64, 0.7, 0.84], [0.5, 0.3, 0.46, 0.84, 0.94], [0.5, 0.26, 0.26, 0.94, 1]]) b.disc(w * x, d * y, w * k / 2, h * z0, h * z1, 'fabric'); } },
  roundCoffee: { group: '客廳', name: '圓茶几', w: 800, d: 800, h: 400, circle: true, tag: true, make: (b, w, d, h) => { for (const a of [0, 1, 2]) b.disc(w / 2 + Math.cos(a * 2.094) * w * 0.34, d / 2 + Math.sin(a * 2.094) * d * 0.34, Math.min(22, w * 0.04), 0, h - 35, 'dark'); b(0, 0, w, d, h - 35, h, 'wood', 'round'); } },
  sideTable: { group: '客廳', name: '邊桌', w: 450, d: 450, h: 550, circle: true, make: (b, w, d, h) => { b(w * 0.18, d * 0.18, w * 0.82, d * 0.82, 0, 20, 'dark', 'round'); b.disc(w / 2, d / 2, w * 0.04, 20, h - 25, 'dark'); b(0, 0, w, d, h - 25, h, 'wood', 'round'); } },
  console: { group: '客廳', name: '玄關桌', w: 1000, d: 350, h: 850, tag: true, make: (b, w, d, h) => { table(130, 40)(b, w, d, h); b(40, 40, w - 40, d - 40, h * 0.2, h * 0.23, 'wood'); } },
  shoes: { group: '客廳', name: '鞋櫃', w: 1000, d: 350, h: 1100, tag: true, make: cabinet(500, 'wood', 'white') },
  display: {
    group: '客廳', name: '展示櫃', w: 900, d: 400, h: 2000, tag: true, make: (b, w, d, h) => {
      b(0, 0, w, 20, 0, h, 'wood'); b(0, 20, 20, d, 0, h, 'wood'); b(w - 20, 20, w, d, 0, h, 'wood');
      for (let i = 0; i < 5; i++) b(20, 20, w - 20, d - 15, h * i / 5, h * i / 5 + 20, 'wood');
      b(0, 0, w, d, h - 25, h, 'wood');
      b(20, d - 12, w - 20, d - 4, 20, h - 25, 'glass');
    },
  },
  coat: { group: '客廳', name: '衣帽架', w: 500, d: 500, h: 1750, circle: true, make: (b, w, d, h) => { b(w * 0.15, d * 0.15, w * 0.85, d * 0.85, 0, 30, 'wood', 'round'); b.disc(w / 2, d / 2, w * 0.05, 30, h, 'wood'); for (const a of [0, 45, 90, 135]) { const t = turned(b, w / 2, d / 2, a, w, d); t(0, d / 2 - 12, w, d / 2 + 12, h * 0.88, h * 0.9, 'wood'); } } },
  altar: {
    group: '客廳', name: '神桌', w: 1260, d: 600, h: 1270, tag: true, hLabel: '桌高', make: (b, w, d, h) => {
      legs(b, w, d, h - 60, Math.min(80, w / 10), 'clay', 30);
      b(40, 40, w - 40, d - 30, h * 0.72, h - 60, 'clay');
      b(0, 0, w, d, h - 60, h, 'clay');
      b(w * 0.25, 20, w * 0.75, d * 0.35, h, h + 420, 'clay');
      b.disc(w / 2, d * 0.7, Math.min(70, d * 0.12), h, h + 110, 'metal');
      for (const x of [w * 0.14, w * 0.86]) b.disc(x, d * 0.5, Math.min(45, d * 0.08), h, h + 240, 'clay');
    },
  },
  fireplace: { group: '客廳', name: '壁爐', w: 1300, d: 400, h: 1100, tag: true, make: (b, w, d, h) => { b(w * 0.05, 0, w * 0.25, d * 0.85, 0, h - 80, 'stone'); b(w * 0.75, 0, w * 0.95, d * 0.85, 0, h - 80, 'stone'); b(w * 0.25, 0, w * 0.75, d * 0.3, 0, h - 80, 'dark'); b(w * 0.25, d * 0.3, w * 0.75, d * 0.85, h * 0.62, h - 80, 'stone'); b(w * 0.32, d * 0.4, w * 0.68, d * 0.7, 0, h * 0.12, 'wood'); b(0, 0, w, d, h - 80, h, 'stone'); } },
  screen: { group: '客廳', name: '屏風', w: 1600, d: 350, h: 1700, make: (b, w, d, h) => { const n = 4, t = Math.min(30, d * 0.1); for (let i = 0; i < n; i++) { const x0 = w * i / n, x1 = w * (i + 1) / n, [p, q] = i % 2 ? [d - t, 0] : [0, d - t]; b.poly([{ x: x0, y: p }, { x: x1, y: q }, { x: x1, y: q + t }, { x: x0, y: p + t }], 0, h, i % 2 ? 'wood' : 'linen'); } } },
  lamp: { group: '客廳', name: '立燈', w: 400, d: 400, h: 1600, circle: true, make: (b, w, d, h) => { b(w * 0.14, d * 0.14, w * 0.86, d * 0.86, 0, 25, 'dark', 'round'); b.disc(w / 2, d / 2, w * 0.03, 25, h * 0.8, 'dark'); b(0, 0, w, d, h * 0.8, h * 0.98, 'linen', 'round'); b(w * 0.3, d * 0.3, w * 0.7, d * 0.7, h * 0.98, h, 'white', 'round'); } },
  rug: { group: '客廳', name: '地毯', w: 2300, d: 1600, h: 12, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.8, 'fabric'); const t = Math.min(w, d) * 0.07; b(t, t, w - t, d - t, h * 0.8, h, 'linen'); } },
  roundRug: { group: '客廳', name: '圓地毯', w: 1800, d: 1800, h: 12, circle: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.8, 'fabric', 'round'); b(w * 0.08, d * 0.08, w * 0.92, d * 0.92, h * 0.8, h, 'linen', 'round'); } },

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
  set4: { group: '餐廚', name: '四人餐桌組', w: 1300, d: 1400, h: 750, make: diningSet(2, 0) },
  set6: { group: '餐廚', name: '六人餐桌組', w: 2200, d: 1450, h: 750, make: diningSet(2, 1) },
  set8: { group: '餐廚', name: '八人餐桌組', w: 2800, d: 1500, h: 750, make: diningSet(3, 1) },
  round4: { group: '餐廚', name: '四人圓桌組', w: 1700, d: 1700, h: 750, circle: true, make: roundSet(4) },
  round10: { group: '餐廚', name: '十人圓桌組', w: 2700, d: 2700, h: 750, circle: true, make: roundSet(10) },
  stool: { group: '餐廚', name: '圓凳', w: 350, d: 350, h: 450, circle: true, make: (b, w, d, h) => { for (let i = 0; i < 4; i++) b.disc(w / 2 + Math.cos(i * 1.571 + 0.785) * w * 0.36, d / 2 + Math.sin(i * 1.571 + 0.785) * d * 0.36, w * 0.05, 0, h - 35, 'wood'); b(0, 0, w, d, h - 35, h, 'wood', 'round'); } },
  barStool: { group: '餐廚', name: '吧台椅', w: 400, d: 400, h: 750, circle: true, hLabel: '座高', make: (b, w, d, h) => { b(w * 0.06, d * 0.06, w * 0.94, d * 0.94, 0, 20, 'metal', 'round'); b.disc(w / 2, d / 2, w * 0.07, 20, h - 60, 'metal'); b(w * 0.02, d * 0.02, w * 0.98, d * 0.98, h - 60, h, 'cushion', 'round'); } },
  bench: { group: '餐廚', name: '長凳', w: 1200, d: 350, h: 450, make: table(40, 50) },
  barTable: { group: '餐廚', name: '吧台桌', w: 1500, d: 450, h: 1050, tag: true, make: table(40, 50) },
  counterL: {
    group: '餐廚', name: 'L 型流理台', w: 2400, d: 1800, h: 850, tag: false, handed: true, hollow: true, make: (b, w, d, h) => {
      const k = Math.min(600, Math.min(w, d) * 0.5);
      b(0, 0, w, k - 40, 0, h - 40, 'white');
      b(0, k - 40, k - 40, d, 0, h - 40, 'white');
      doors(turned(b, (w + k) / 2, k - 30, 0, w - k, 20), w - k, 0, 20, 90, h - 50, Math.max(1, Math.round((w - k) / 450)), 'cushion');
      doors(turned(b, k - 30, (d + k) / 2, 270, d - k, 20), d - k, 0, 20, 90, h - 50, Math.max(1, Math.round((d - k) / 450)), 'cushion');
      b.poly([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: k }, { x: k, y: k }, { x: k, y: d }, { x: 0, y: d }], h - 40, h, 'metal');
      b(w * 0.55, k * 0.22, w * 0.55 + Math.min(700, w * 0.3), k * 0.82, h, h + 4, 'water', 30);
      const fx = w * 0.55 + Math.min(350, w * 0.15);
      b(fx - 12, k * 0.06, fx + 12, k * 0.4, h + 225, h + 250, 'metal');
      b(fx - 15, k * 0.06, fx + 15, k * 0.12, h, h + 225, 'metal');
      const y = d - Math.min(700, (d - k) * 0.7) - 60, l = Math.min(700, (d - k) * 0.7), r = Math.min(k * 0.24, l * 0.2);
      b(k * 0.1, y, k * 0.9, y + l, h, h + 12, 'dark', 20);
      for (const s of [0.27, 0.73]) b.disc(k / 2, y + l * s, r, h + 12, h + 35, 'metal');
    },
  },
  island: { group: '餐廚', name: '中島', w: 1800, d: 900, h: 900, tag: true, make: (b, w, d, h) => { const t = Math.min(300, d * 0.33); b(40, 40, w - 40, d - t, 0, h - 40, 'white'); doors(turned(b, w / 2, 30, 180, w - 80, 20), w - 80, 0, 20, 90, h - 50, Math.max(1, Math.round(w / 500)), 'cushion'); b(0, 0, w, d, h - 40, h, 'stone'); } },
  wallCab: { group: '餐廚', name: '吊櫃', w: 1200, d: 350, h: 700, z: 1500, tag: true, make: cabinet(400, 'white') },
  hood: { group: '餐廚', name: '抽油煙機', w: 800, d: 480, h: 600, z: 1550, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.18, 'metal'); b(w * 0.12, 0, w * 0.88, d * 0.75, h * 0.18, h * 0.4, 'metal'); b(w * 0.34, 0, w * 0.66, d * 0.5, h * 0.4, h, 'metal'); } },
  induction: { group: '餐廚', name: '感應爐', w: 600, d: 600, h: 850, make: (b, w, d, h) => { counter(b, w, d, h); b(w * 0.05, d * 0.12, w * 0.95, d * 0.9, h, h + 6, 'dark', 20); for (const [x, y, r] of [[0.28, 0.33, 0.15], [0.72, 0.33, 0.12], [0.28, 0.7, 0.12], [0.72, 0.7, 0.15]]) b.disc(w * x, d * y, Math.min(w, d) * r, h + 6, h + 8, 'metal'); } },
  sink2: {
    group: '餐廚', name: '雙槽水槽', w: 1000, d: 600, h: 850, make: (b, w, d, h) => {
      counter(b, w, d, h);
      b(w * 0.06, d * 0.2, w * 0.94, d * 0.88, h, h + 3, 'metal', 30);
      b(w * 0.09, d * 0.25, w * 0.49, d * 0.83, h + 3, h + 8, 'water', 30);
      b(w * 0.52, d * 0.25, w * 0.91, d * 0.83, h + 3, h + 8, 'water', 30);
      b(w / 2 - 12, d * 0.07, w / 2 + 12, d * 0.42, h + 225, h + 250, 'metal');
      b(w / 2 - 15, d * 0.07, w / 2 + 15, d * 0.12, h, h + 225, 'metal');
    },
  },
  pantry: { group: '餐廚', name: '電器櫃', w: 600, d: 600, h: 2100, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 22, 0, h, 'wood'); b(4, d - 22, w - 4, d, 60, h * 0.28, 'cushion'); b(w * 0.06, d - 22, w * 0.94, d - 8, h * 0.31, h * 0.53, 'dark'); b(w * 0.06, d - 22, w * 0.94, d - 8, h * 0.56, h * 0.72, 'dark'); b(4, d - 22, w - 4, d, h * 0.75, h - 6, 'cushion'); } },
  sideboard: { group: '餐廚', name: '餐邊櫃', w: 1600, d: 450, h: 850, tag: true, make: cabinet(400) },
  fridge2: { group: '餐廚', name: '對開冰箱', w: 920, d: 750, h: 1800, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 60, 0, h, 'metal'); b(0, d - 60, w * 0.5 - 3, d, 40, h, 'white'); b(w * 0.5 + 3, d - 60, w, d, 40, h, 'white'); } },
  wine: { group: '餐廚', name: '酒櫃', w: 600, d: 600, h: 1400, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 30, 0, h, 'dark'); b(w * 0.05, d - 26, w * 0.95, d, h * 0.06, h * 0.96, 'glass'); } },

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
  bed35: { group: '臥室', name: '單人加大床', w: 1220, d: 1950, h: 950, hLabel: '床頭高', make: bed(1) },
  bed7: { group: '臥室', name: '特大雙人床', w: 1820, d: 2190, h: 950, hLabel: '床頭高', make: bed(2) },
  mattress: { group: '臥室', name: '床墊', w: 1500, d: 1880, h: 250, make: (b, w, d, h) => { b(0, 0, w, d, 0, h, 'linen', 60); const n = w > 1100 ? 2 : 1, pw = Math.min(700, w * 0.86 / n); for (let i = 0; i < n; i++) b(w * (i + 0.5) / n - pw / 2, 60, w * (i + 0.5) / n + pw / 2, 60 + Math.min(400, d * 0.2), h, h + 90, 'white', 70); b(0, d * 0.36, w, d, h, h + 25, 'fabric', 40); } },
  daybed: { group: '臥室', name: '坐臥兩用床', w: 2000, d: 950, h: 850, make: (b, w, d, h) => { const t = Math.min(60, d * 0.07); b(0, 0, w, t, 0, h, 'wood'); b(0, t, t, d, 0, h * 0.8, 'wood'); b(w - t, t, w, d, 0, h * 0.8, 'wood'); b(t, t, w - t, d, h * 0.15, h * 0.3, 'wood'); b(t, t, w - t, d, h * 0.3, h * 0.52, 'linen', 40); for (let i = 0; i < 3; i++) b(t + 30 + i * (w - t * 2) / 3, t, t + (i + 1) * (w - t * 2) / 3 - 30, t + d * 0.2, h * 0.52, h * 0.9, 'cushion', 50); } },
  tatami: { group: '臥室', name: '和室地板', w: 2700, d: 1800, h: 300, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h - 40, 'wood'); const n = Math.max(1, Math.round(w / 900)); for (let i = 0; i < n; i++) b(w * i / n + 12, 12, w * (i + 1) / n - 12, d - 12, h - 40, h, 'linen'); } },
  bedBench: { group: '臥室', name: '床尾椅', w: 1200, d: 400, h: 450, make: (b, w, d, h) => { legs(b, w, d, h * 0.6, 40, 'wood', 30); b(0, 0, w, d, h * 0.6, h, 'cushion', 50); } },
  sliding: { group: '臥室', name: '拉門衣櫃', w: 2000, d: 650, h: 2300, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 70, 0, h, 'wood'); b(0, d - 70, w, d, h - 50, h, 'wood'); b(0, d - 70, w * 0.52, d - 38, 20, h - 50, 'cushion'); b(w * 0.48, d - 32, w, d, 20, h - 50, 'white'); } },
  wardrobeL: {
    group: '臥室', name: 'L 型衣櫃', w: 2400, d: 1800, h: 2300, handed: true, hollow: true, make: (b, w, d, h) => {
      const k = Math.min(600, Math.min(w, d) * 0.5);
      b.poly([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: k - 22 }, { x: k - 22, y: k - 22 }, { x: k - 22, y: d }, { x: 0, y: d }], 0, h, 'wood');
      doors(turned(b, (w + k) / 2, k - 11, 0, w - k, 22), w - k, 0, 22, 60, h - 6, Math.max(1, Math.round((w - k) / 500)), 'cushion');
      doors(turned(b, k - 11, (d + k) / 2, 270, d - k, 22), d - k, 0, 22, 60, h - 6, Math.max(1, Math.round((d - k) / 500)), 'cushion');
    },
  },
  openCloset: { group: '臥室', name: '開放衣架', w: 1200, d: 450, h: 1800, tag: true, make: (b, w, d, h) => { const t = Math.min(30, w / 20); legs(b, w, d, h, t, 'metal'); b(t, t, w - t, d - t, h * 0.1, h * 0.12, 'wood'); b(0, d / 2 - 12, w, d / 2 + 12, h - 30, h, 'metal'); for (let i = 0; i < 6; i++) b(w * (0.14 + i * 0.13), d * 0.06, w * (0.14 + i * 0.13) + w * 0.045, d * 0.94, h * 0.42, h - 90, i % 2 ? 'fabric' : 'linen'); } },
  drawers: { group: '臥室', name: '斗櫃', w: 800, d: 450, h: 1000, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 22, 0, h, 'wood'); const n = Math.max(2, Math.round(h / 240)); for (let i = 0; i < n; i++) b(6, d - 22, w - 6, d, h * i / n + 8, h * (i + 1) / n - 8, 'cushion'); } },
  mirror: { group: '臥室', name: '穿衣鏡', w: 500, d: 350, h: 1650, make: (b, w, d, h) => { b(w * 0.1, 0, w * 0.9, d, 0, 30, 'wood'); b(0, d * 0.42, w, d * 0.56, 30, h, 'wood'); b(w * 0.07, d * 0.56, w * 0.93, d * 0.6, 70, h - 50, 'water'); } },
  safe: { group: '臥室', name: '保險箱', w: 450, d: 450, h: 600, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 30, 0, h, 'dark', 15); b(w * 0.06, d - 30, w * 0.94, d - 10, h * 0.05, h * 0.95, 'metal'); b(w * 0.42, d - 10, w * 0.58, d, h * 0.45, h * 0.57, 'dark'); } },

  crib: { group: '兒童', name: '嬰兒床', w: 700, d: 1300, h: 950, make: (b, w, d, h) => { const t = Math.min(35, w * 0.06); b(0, 0, w, t, 0, h, 'wood'); b(0, d - t, w, d, 0, h, 'wood'); b(t, t, w - t, d - t, h * 0.3, h * 0.42, 'linen', 20); for (const x of [0, w - t]) { b(x, t, x + t, d - t, h * 0.2, h * 0.25, 'wood'); b(x, t, x + t, d - t, h * 0.94, h, 'wood'); for (let i = 1; i < 9; i++) b(x + t * 0.3, d * i / 9 - 8, x + t * 0.7, d * i / 9 + 8, h * 0.25, h * 0.94, 'wood'); } b(w * 0.25, d * 0.08, w * 0.75, d * 0.24, h * 0.42, h * 0.48, 'white', 40); } },
  kidBed: { group: '兒童', name: '兒童床', w: 950, d: 1700, h: 750, hLabel: '床頭高', make: bed(1) },
  bunk: {
    group: '兒童', name: '上下舖', w: 1060, d: 2000, h: 1700, handed: true, make: (b, w, d, h) => {
      const t = Math.min(60, w * 0.06);
      legs(b, w, d, h, t, 'wood');
      for (const z of [h * 0.16, h * 0.72]) { b(t * 0.4, t * 0.4, w - t * 0.4, d - t * 0.4, z, z + 60, 'wood'); b(t, t, w - t, d - t, z + 60, z + 210, 'linen', 30); b(w * 0.18, t + 40, w * 0.82, t + d * 0.17, z + 210, z + 280, 'white', 50); }
      b(t, d * 0.4, w - t, d - t, h * 0.72 + 210, h * 0.72 + 235, 'fabric', 30);
      b(0, t, 25, d - t, h - 60, h, 'wood'); b(w - 25, t, w, d * 0.7, h - 60, h, 'wood');
      for (let i = 1; i < 6; i++) b(w - 40, d * 0.74, w, d * 0.94, h * 0.72 * i / 6, h * 0.72 * i / 6 + 25, 'wood');
    },
  },
  loft: { group: '兒童', name: '高架床', w: 1060, d: 2000, h: 1950, handed: true, make: (b, w, d, h) => { const t = Math.min(60, w * 0.06), z = h * 0.78; legs(b, w, d, h, t, 'metal'); b(t, d * 0.1, w * 0.62, d * 0.62, h * 0.36, h * 0.38, 'wood'); b(t * 0.4, t * 0.4, w - t * 0.4, d - t * 0.4, z, z + 60, 'metal'); b(t, t, w - t, d - t, z + 60, z + 200, 'linen', 30); b(w * 0.18, t + 40, w * 0.82, t + d * 0.17, z + 200, z + 270, 'white', 50); b(t, d * 0.4, w - t, d - t, z + 200, z + 225, 'fabric', 30); for (let i = 1; i < 7; i++) b(w - 40, d * 0.74, w, d * 0.94, z * i / 7, z * i / 7 + 25, 'metal'); } },
  changing: { group: '兒童', name: '尿布台', w: 800, d: 550, h: 900, tag: true, make: (b, w, d, h) => { cabinet(800, 'white', 'cushion')(b, w, d, h - 100); b(0, 0, w, 20, h - 100, h, 'white'); b(0, 20, 20, d, h - 100, h, 'white'); b(w - 20, 20, w, d, h - 100, h, 'white'); b(40, 40, w - 40, d - 20, h - 100, h - 40, 'linen', 40); } },
  kidDesk: { group: '兒童', name: '兒童書桌', w: 1000, d: 550, h: 600, tag: true, make: (b, w, d, h) => { desk(b, w, d, h); b(w * 0.05, 0, w * 0.95, d * 0.3, h + 220, h + 240, 'wood'); for (const x of [w * 0.05, w * 0.93]) b(x, 0, x + w * 0.02, d * 0.3, h, h + 220, 'wood'); } },
  kidTable: { group: '兒童', name: '遊戲桌椅', w: 1200, d: 1200, h: 500, circle: true, make: roundSet(3) },
  toys: { group: '兒童', name: '玩具櫃', w: 1000, d: 400, h: 900, tag: true, make: (b, w, d, h) => { b(0, 0, w, 15, 0, h, 'white'); for (const x of [0, w / 2 - 9, w - 18]) b(x, 15, x + 18, d, 0, h, 'white'); for (let i = 0; i < 3; i++) for (const x of [0, 1]) { const z = h * i / 3; b(x * w / 2 + 18, 15, (x + 1) * w / 2 - 18, d - 5, z, z + 15, 'white'); b(x * w / 2 + 35, 40, (x + 1) * w / 2 - 35, d - 20, z + 15, z + h * 0.2, (['clay', 'water', 'felt'] as const)[(i + x) % 3]); } b(0, 0, w, d, h - 18, h, 'white'); } },
  highchair: { group: '兒童', name: '兒童餐椅', w: 520, d: 600, h: 950, make: (b, w, d, h) => { legs(b, w, d, h * 0.53, 30, 'wood', Math.min(w, d) * 0.1); b(w * 0.08, d * 0.08, w * 0.92, d * 0.92, h * 0.52, h * 0.58, 'cushion', 30); b(w * 0.1, d * 0.05, w * 0.9, d * 0.15, h * 0.58, h, 'cushion', 20); b(w * 0.05, d * 0.5, w * 0.95, d * 0.95, h * 0.74, h * 0.77, 'white', 60); } },
  playpen: { group: '兒童', name: '遊戲圍欄', w: 1800, d: 1500, h: 650, make: (b, w, d, h) => { const t = 40; b(t, t, w - t, d - t, 0, 20, 'linen'); b(0, 0, w, t, 0, h, 'white'); b(0, d - t, w, d, 0, h, 'white'); b(0, t, t, d - t, 0, h, 'white'); b(w - t, t, w, d - t, 0, h, 'white'); } },
  playMat: { group: '兒童', name: '遊戲墊', w: 1800, d: 1200, h: 15, make: (b, w, d, h) => { const n = Math.max(1, Math.round(w / 600)), m = Math.max(1, Math.round(d / 600)); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) b(w * i / n, d * j / m, w * (i + 1) / n, d * (j + 1) / m, 0, h, (i + j) % 2 ? 'water' : 'linen'); } },
  slide: { group: '兒童', name: '溜滑梯', w: 600, d: 1800, h: 1000, make: (b, w, d, h) => { const a = d * 0.28, z = h * 0.75, L = d * 0.94 - a; for (let i = 0; i < 4; i++) b(w * 0.15, a * 0.15 * i, w * 0.85, a * 0.15 * (i + 1), 0, z * (i + 1) / 4, 'clay'); b(w * 0.05, a * 0.6, w * 0.95, a, 0, z, 'clay'); for (const x of [0, w * 0.93]) b(x, a * 0.3, x + w * 0.07, a, z * 0.5, h, 'water'); const k = -z * 0.9 / L, mid = z * 0.55; b.poly([{ x: w * 0.1, y: a }, { x: w * 0.9, y: a }, { x: w * 0.9, y: a + L }, { x: w * 0.1, y: a + L }], mid - 40, mid, 'water', { tilt: { x: 0, y: k } }); b(w * 0.1, a + L, w * 0.9, d, z * 0.05, z * 0.1, 'water'); } },
  stroller: { group: '兒童', name: '嬰兒車', w: 550, d: 900, h: 1050, make: (b, w, d, h) => { for (const x of [w * 0.07, w * 0.93]) for (const y of [d * 0.25, d * 0.85]) wheel(b, x, y, w * 0.08, Math.min(d, h) * 0.12); b(w * 0.1, d * 0.22, w * 0.9, d * 0.28, h * 0.1, h * 0.14, 'dark'); b(w * 0.1, d * 0.82, w * 0.9, d * 0.88, h * 0.1, h * 0.14, 'dark'); for (const x of [w * 0.12, w * 0.82]) for (const y of [0.24, 0.82]) b(x, d * y, x + w * 0.06, d * (y + 0.04), h * 0.12, h * 0.4, 'dark'); b(w * 0.14, d * 0.2, w * 0.86, d * 0.95, h * 0.35, h * 0.5, 'fabric', 60); b(w * 0.14, d * 0.2, w * 0.86, d * 0.58, h * 0.5, h * 0.82, 'dark', 80); b(w * 0.1, 0, w * 0.9, d * 0.05, h * 0.95, h, 'dark'); for (const x of [w * 0.1, w * 0.86]) b(x, d * 0.03, x + w * 0.04, d * 0.2, h * 0.5, h * 0.97, 'dark'); } },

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
  deskL: { group: '書房', name: 'L 型書桌', w: 1600, d: 1400, h: 750, handed: true, hollow: true, make: (b, w, d, h) => { const k = Math.min(600, Math.min(w, d) * 0.5); for (const [x, y] of [[20, 20], [w - 60, 20], [w - 60, k - 60], [20, d - 60], [k - 60, d - 60]]) b(x, y, x + 40, y + 40, 0, h - 30, 'metal'); b.poly([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: k }, { x: k, y: k }, { x: k, y: d }, { x: 0, y: d }], h - 30, h, 'wood'); screen(b, (w + k * 0.6) / 2, k * 0.05, h, Math.min(600, w * 0.35), k * 0.9); } },
  pcDesk: { group: '書房', name: '電腦桌', w: 1200, d: 600, h: 750, make: (b, w, d, h) => { desk(b, w, d, h); screen(b, w / 2, d * 0.08, h, Math.min(600, w * 0.5), d * 0.85); b(w - 260, d * 0.15, w - 70, d * 0.8, 20, h * 0.6, 'dark'); } },
  standDesk: { group: '書房', name: '升降桌', w: 1400, d: 700, h: 1050, tag: true, make: (b, w, d, h) => { for (const x of [w * 0.14, w * 0.8]) { b(x, d * 0.05, x + w * 0.06, d * 0.95, 0, 30, 'dark'); b(x + w * 0.01, d * 0.42, x + w * 0.05, d * 0.58, 30, h - 30, 'metal'); } b(0, 0, w, d, h - 30, h, 'wood'); } },
  desk2: { group: '書房', name: '雙人書桌', w: 2000, d: 600, h: 750, make: (b, w, d, h) => { desk(b, w, d, h); b(w / 2 - 15, 20, w / 2 + 15, d - 20, 0, h - 30, 'wood'); for (const s of [0.25, 0.75]) screen(b, w * s, d * 0.08, h, Math.min(550, w * 0.3), d * 0.85); } },
  guest: { group: '書房', name: '會客椅', w: 600, d: 600, h: 850, make: (b, w, d, h) => { const s = h * 0.52; legs(b, w, d, s - 70, 30, 'metal', Math.min(w, d) * 0.09); b(w * 0.08, d * 0.08, w * 0.92, d, s - 70, s, 'cushion', 50); b(w * 0.08, 0, w * 0.92, d * 0.13, s, h, 'cushion', 30); for (const x of [0, w * 0.92]) b(x, d * 0.05, x + w * 0.08, d * 0.85, s + 150, s + 180, 'metal'); } },
  meeting: { group: '書房', name: '會議桌組', w: 3200, d: 2000, h: 750, make: diningSet(4, 1) },
  bookLow: { group: '書房', name: '矮書櫃', w: 1200, d: 300, h: 850, tag: true, make: (b, w, d, h) => { const n = Math.max(1, Math.round(w / 400)), m = Math.max(1, Math.round(h / 400)); b(0, 0, w, 10, 0, h, 'wood'); for (let i = 0; i <= n; i++) { const x = (w - 20) * i / n; b(x, 10, x + 20, d, 0, h - 20, 'wood'); } for (let i = 0; i < m; i++) b(20, 10, w - 20, d - 5, (h - 20) * i / m, (h - 20) * i / m + 20, 'wood'); b(0, 0, w, d, h - 20, h, 'wood'); } },
  files: { group: '書房', name: '檔案櫃', w: 450, d: 600, h: 1050, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 20, 0, h, 'metal'); for (let i = 0; i < 3; i++) { b(6, d - 20, w - 6, d - 6, h * i / 3 + 8, h * (i + 1) / 3 - 8, 'white'); b(w * 0.35, d - 6, w * 0.65, d, h * (i + 0.7) / 3, h * (i + 0.7) / 3 + 20, 'dark'); } } },
  printer: { group: '書房', name: '影印機', w: 600, d: 650, h: 1100, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.72, 'white', 20); b(0, 0, w * 0.75, d * 0.8, h * 0.78, h, 'metal', 20); b(0, 0, w, d * 0.1, h * 0.72, h * 0.78, 'dark'); b(w * 0.8, d * 0.72, w * 0.98, d * 0.98, h * 0.72, h * 0.8, 'dark'); } },
  whiteboard: { group: '書房', name: '白板', w: 1800, d: 60, h: 1100, z: 900, make: panel('metal', 'white') },
  reception: { group: '書房', name: '接待櫃檯', w: 1800, d: 750, h: 1100, tag: true, make: (b, w, d, h) => { b(0, 0, w, d * 0.68, h * 0.64, h * 0.68, 'wood'); b(0, 0, 30, d * 0.68, 0, h * 0.64, 'wood'); b(w - 30, 0, w, d * 0.68, 0, h * 0.64, 'wood'); b(0, d * 0.68, w, d * 0.92, 0, h - 40, 'white'); b(0, d * 0.58, w, d, h - 40, h, 'stone'); } },
  cubicle: { group: '書房', name: '辦公隔間', w: 1500, d: 1500, h: 1200, hLabel: '隔板高', hollow: true, make: (b, w, d, h) => { const t = Math.min(50, w * 0.05); b(0, 0, w, t, 0, h, 'fabric'); b(0, t, t, d, 0, h, 'fabric'); b(w - t, t, w, d, 0, h, 'fabric'); const k = Math.min(650, d * 0.48); b(t, t, w - t, k, h * 0.6, h * 0.63, 'wood'); screen(b, w / 2, t + k * 0.05, h * 0.63, Math.min(550, w * 0.4), (k - t) * 0.85); } },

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
  toiletWall: { group: '衛浴', name: '壁掛馬桶', w: 360, d: 540, h: 400, make: (b, w, d, h) => { b(w * 0.08, 0, w * 0.92, d * 0.9, h * 0.25, h * 0.86, 'white', 120); b(0, d * 0.02, w, d, h * 0.86, h, 'white', w * 0.42); b(w * 0.14, d * 0.2, w * 0.86, d * 0.93, h, h + 5, 'water', 'round'); } },
  squat: { group: '衛浴', name: '蹲式馬桶', w: 420, d: 650, h: 200, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.5, 'white', 60); b(w * 0.3, d * 0.16, w * 0.7, d * 0.92, h * 0.5, h * 0.5 + 4, 'water', w * 0.2); b(w * 0.24, 0, w * 0.76, d * 0.14, h * 0.5, h, 'white', 30); } },
  urinal: { group: '衛浴', name: '小便斗', w: 350, d: 350, h: 700, z: 400, make: (b, w, d, h) => { b(0, 0, w, d * 0.35, 0, h, 'white', 20); b(0, d * 0.35, w, d, 0, h * 0.35, 'white', w * 0.3); b(w * 0.18, d * 0.38, w * 0.82, d * 0.86, h * 0.35, h * 0.35 + 4, 'water', 'round'); } },
  bidet: { group: '衛浴', name: '淨身盆', w: 360, d: 560, h: 400, make: (b, w, d, h) => { b(w * 0.12, 0, w * 0.88, d * 0.85, 0, h * 0.7, 'white', 80); b(0, 0, w, d, h * 0.7, h, 'white', w * 0.42); b(w * 0.16, d * 0.24, w * 0.84, d * 0.92, h, h + 4, 'water', 'round'); b(w * 0.45, d * 0.08, w * 0.55, d * 0.2, h, h + 120, 'metal'); } },
  basin2: {
    group: '衛浴', name: '雙槽洗手台', w: 1400, d: 520, h: 850, make: (b, w, d, h) => {
      cabinet(450)(b, w, d - 10, h - 100);
      b(0, 0, w, d, h - 100, h, 'white', 20);
      for (const s of [0.27, 0.73]) { b(w * s - w * 0.17, d * 0.28, w * s + w * 0.17, d * 0.9, h, h + 4, 'water', 'round'); b(w * s - 12, d * 0.08, w * s + 12, d * 0.42, h + 110, h + 135, 'metal'); b(w * s - 12, d * 0.08, w * s + 12, d * 0.13, h, h + 110, 'metal'); }
    },
  },
  pedestal: { group: '衛浴', name: '立柱面盆', w: 520, d: 430, h: 850, make: (b, w, d, h) => { b(w * 0.36, d * 0.1, w * 0.64, d * 0.6, 0, h * 0.8, 'white', 40); b(0, 0, w, d, h * 0.8, h, 'white', Math.min(w, d) * 0.35); b(w * 0.14, d * 0.28, w * 0.86, d * 0.9, h, h + 4, 'water', 'round'); b(w * 0.47, d * 0.08, w * 0.53, d * 0.4, h + 90, h + 112, 'metal'); b(w * 0.47, d * 0.08, w * 0.53, d * 0.14, h, h + 90, 'metal'); } },
  mirrorCab: { group: '衛浴', name: '鏡櫃', w: 600, d: 150, h: 700, z: 1250, make: (b, w, d, h) => { b(0, 0, w, d - 15, 0, h, 'wood'); doors(b, w, d - 15, d, 4, h - 4, Math.max(1, Math.round(w / 350)), 'water'); } },
  tubFree: { group: '衛浴', name: '獨立浴缸', w: 1700, d: 800, h: 580, make: (b, w, d, h) => { b(w * 0.05, d * 0.06, w * 0.95, d * 0.94, 0, h * 0.5, 'white', d * 0.44); b(0, 0, w, d, h * 0.5, h, 'white', d * 0.5); b(w * 0.05, d * 0.1, w * 0.95, d * 0.9, h, h + 4, 'water', d * 0.4); } },
  spa: { group: '衛浴', name: '按摩浴缸', w: 1800, d: 1800, h: 750, circle: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.9, 'wood', 'round'); b(0, 0, w, d, h * 0.9, h, 'white', 'round'); b(w * 0.1, d * 0.1, w * 0.9, d * 0.9, h, h + 4, 'water', 'round'); for (let i = 0; i < 6; i++) b.disc(w / 2 + Math.cos(i * 1.047) * w * 0.34, d / 2 + Math.sin(i * 1.047) * d * 0.34, w * 0.02, h + 4, h + 8, 'metal'); } },
  showerArc: {
    group: '衛浴', name: '弧形淋浴間', w: 900, d: 900, h: 2000, tag: true, handed: true, make: (b, w, d, h) => {
      const arc = (k: number) => Array.from({ length: 13 }, (_, i) => { const a = i * Math.PI / 24; return { x: (w - k) * (0.45 + 0.55 * Math.sin(a)), y: (d - k) * (0.45 + 0.55 * Math.cos(a)) }; });
      const out = arc(0), inn = arc(14);
      b.poly([{ x: 0, y: 0 }, { x: 0, y: d }, ...out, { x: w, y: 0 }], 0, 60, 'white');
      b(0, d - 12, w * 0.45, d, 60, h, 'glass'); b(w - 12, 0, w, d * 0.45, 60, h, 'glass');
      for (let i = 0; i < 12; i++) b.poly([out[i], out[i + 1], inn[i + 1], inn[i]], 60, h, 'glass');
      b(30, 30, 55, 55, 60, h, 'metal', 'round');
      b(5, 120, 205, 320, h - 55, h - 40, 'metal', 'round');
    },
  },
  bathRack: { group: '衛浴', name: '浴室層架', w: 400, d: 300, h: 1600, tag: true, make: rack(4) },
  towel: { group: '衛浴', name: '毛巾架', w: 600, d: 120, h: 500, z: 1000, make: (b, w, d, h) => { for (const x of [0, w - 20]) b(x, 0, x + 20, d, 0, h, 'metal'); for (const z of [0.05, 0.5, 0.94]) b(20, d * 0.6, w - 20, d * 0.85, h * z, h * z + 20, 'metal'); b(w * 0.2, d * 0.5, w * 0.7, d * 0.95, h * 0.1, h * 0.96, 'linen'); } },
  laundrySink: { group: '衛浴', name: '洗衣槽', w: 600, d: 550, h: 850, tag: true, make: (b, w, d, h) => { cabinet(600, 'white')(b, w, d - 10, h * 0.66); b(0, 0, w, d, h * 0.66, h, 'white', 20); b(w * 0.1, d * 0.2, w * 0.9, d * 0.9, h, h + 4, 'water', 30); b(w * 0.47, d * 0.05, w * 0.53, d * 0.3, h + 130, h + 155, 'metal'); b(w * 0.47, d * 0.05, w * 0.53, d * 0.11, h, h + 130, 'metal'); } },

  washer: {
    group: '家電', name: '洗衣機', w: 600, d: 600, h: 1000, tag: true, make: (b, w, d, h) => {
      b(0, 0, w, d, 0, h, 'white', 30);
      b(w * 0.08, d * 0.04, w * 0.92, d * 0.18, h, h + 40, 'metal', 10);
      b(w * 0.14, d * 0.24, w * 0.86, d * 0.94, h, h + 12, 'dark', 60);
    },
  },
  washerFront: { group: '家電', name: '滾筒洗衣機', w: 600, d: 620, h: 850, tag: true, make: machine('white', 'metal') },
  dryer: { group: '家電', name: '烘衣機', w: 600, d: 620, h: 850, tag: true, make: machine('white', 'dark') },
  washTower: { group: '家電', name: '洗烘堆疊', w: 600, d: 650, h: 1750, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 30, 0, h * 0.495, 'white', 20); b(0, 0, w, d - 30, h * 0.505, h, 'white', 20); for (const z of [0.06, 0.56]) b(w * 0.12, d - 30, w * 0.88, d, h * z, h * (z + 0.3), 'dark'); } },
  dishwasher: { group: '家電', name: '洗碗機', w: 600, d: 600, h: 850, tag: true, make: machine('white', 'metal') },
  oven: { group: '家電', name: '烤箱', w: 600, d: 550, h: 600, z: 600, tag: true, make: machine('dark', 'glass') },
  microwave: { group: '家電', name: '微波爐', w: 480, d: 380, h: 280, z: 850, tag: true, make: (b, w, d, h) => { b(0, 0, w, d - 15, 0, h, 'metal', 10); b(w * 0.03, d - 15, w * 0.74, d, h * 0.08, h * 0.92, 'dark'); b(w * 0.77, d - 15, w * 0.97, d, h * 0.08, h * 0.92, 'white'); } },
  freezer: { group: '家電', name: '冷凍櫃', w: 1000, d: 600, h: 850, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.88, 'white', 20); b(0, 0, w, d * 0.97, h * 0.88, h, 'metal', 20); } },
  water: { group: '家電', name: '飲水機', w: 320, d: 350, h: 1200, make: (b, w, d, h) => { b(0, 0, w, d * 0.94, 0, h * 0.72, 'white', 20); b(w * 0.15, d * 0.94, w * 0.85, d, h * 0.45, h * 0.62, 'dark'); b(w * 0.1, d * 0.13, w * 0.9, d * 0.87, h * 0.72, h, 'water', 'round'); } },
  acIn: { group: '家電', name: '冷氣室內機', w: 850, d: 230, h: 300, z: 2200, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, h * 0.25, h, 'white', 20); b(w * 0.02, 0, w * 0.98, d * 0.8, 0, h * 0.25, 'metal'); b(w * 0.06, d * 0.66, w * 0.94, d * 0.86, h, h + 2, 'metal'); } },
  acOut: { group: '家電', name: '冷氣室外機', w: 800, d: 300, h: 600, tag: true, make: (b, w, d, h) => { b(w * 0.1, 0, w * 0.2, d, 0, h * 0.08, 'dark'); b(w * 0.8, 0, w * 0.9, d, 0, h * 0.08, 'dark'); b(0, 0, w, d * 0.94, h * 0.08, h, 'white', 15); b(w * 0.05, d * 0.94, w * 0.66, d, h * 0.14, h * 0.94, 'dark'); } },
  acStand: { group: '家電', name: '直立式冷氣', w: 500, d: 350, h: 1800, tag: true, make: (b, w, d, h) => { b(0, 0, w, d * 0.94, 0, h, 'white', 40); b(w * 0.12, d * 0.94, w * 0.88, d, h * 0.72, h * 0.95, 'metal'); b(w * 0.12, d * 0.94, w * 0.88, d, h * 0.06, h * 0.4, 'metal'); } },
  heater: { group: '家電', name: '熱水器', w: 400, d: 200, h: 650, z: 1300, tag: true, make: (b, w, d, h) => { b(0, 0, w, d * 0.92, 0, h, 'white', 15); b(w * 0.3, d * 0.92, w * 0.7, d, h * 0.2, h * 0.35, 'dark'); b(w * 0.35, d * 0.2, w * 0.65, d * 0.7, h, h * 1.15, 'metal', 'round'); } },
  boiler: { group: '家電', name: '電熱水器', w: 450, d: 450, h: 900, z: 1100, circle: true, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.95, 'white', 'round'); b(w * 0.12, d * 0.12, w * 0.88, d * 0.88, h * 0.95, h, 'metal', 'round'); } },
  fan: { group: '家電', name: '電風扇', w: 450, d: 450, h: 1250, circle: true, make: (b, w, d, h) => { b(w * 0.08, d * 0.08, w * 0.92, d * 0.92, 0, 30, 'dark', 'round'); b.disc(w / 2, d / 2, w * 0.04, 30, h * 0.7, 'metal'); upright(b, w / 2, d * 0.52, d * 0.16, w / 2, h - w / 2, 'white', 'x'); } },
  dehumid: { group: '家電', name: '除濕機', w: 370, d: 270, h: 600, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h, 'white', 30); b(w * 0.15, d * 0.2, w * 0.85, d * 0.5, h, h + 6, 'dark'); b(w * 0.15, d * 0.62, w * 0.85, d * 0.82, h, h + 4, 'metal'); } },
  purifier: { group: '家電', name: '空氣清淨機', w: 380, d: 380, h: 700, circle: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h, 'white', 'round'); b(w * 0.15, d * 0.15, w * 0.85, d * 0.85, h, h + 6, 'dark', 'round'); b(w * 0.35, d * 0.35, w * 0.65, d * 0.65, h + 6, h + 12, 'metal', 'round'); } },
  robot: { group: '家電', name: '掃地機器人', w: 350, d: 400, h: 350, make: (b, w, d, h) => { b(w * 0.1, 0, w * 0.9, d * 0.35, 0, h, 'white', 20); b(0, d * 0.125, w, d, 0, h * 0.28, 'dark', 'round'); b(w * 0.35, d * 0.45, w * 0.65, d * 0.71, h * 0.28, h * 0.34, 'metal', 'round'); } },
  tvWall: { group: '家電', name: '壁掛電視', w: 1450, d: 80, h: 830, z: 900, make: panel('metal', 'dark') },
  speaker: { group: '家電', name: '落地喇叭', w: 250, d: 350, h: 1000, make: (b, w, d, h) => { b(0, 0, w, d * 0.95, 0, h, 'wood'); b(w * 0.08, d * 0.95, w * 0.92, d, h * 0.05, h * 0.95, 'dark'); } },
  projector: { group: '家電', name: '投影布幕', w: 2200, d: 100, h: 1400, z: 900, make: (b, w, d, h) => { b(0, 0, w, d, h * 0.93, h, 'white'); b(w * 0.03, d * 0.4, w * 0.97, d * 0.55, h * 0.03, h * 0.93, 'white'); b(w * 0.03, d * 0.3, w * 0.97, d * 0.65, 0, h * 0.03, 'dark'); } },

  piano: { group: '休閒', name: '直立鋼琴', w: 1500, d: 620, h: 1200, make: (b, w, d, h) => { b(0, 0, w, d * 0.55, 0, h, 'dark'); b(0, d * 0.55, w, d, h * 0.5, h * 0.58, 'dark'); for (const x of [0, w * 0.94]) b(x, d * 0.55, x + w * 0.06, d, 0, h * 0.64, 'dark'); b(w * 0.06, d * 0.66, w * 0.94, d * 0.95, h * 0.58, h * 0.6, 'white'); b(w * 0.06, d * 0.66, w * 0.94, d * 0.82, h * 0.6, h * 0.61, 'dark'); } },
  grand: {
    group: '休閒', name: '平台鋼琴', w: 1500, d: 1800, h: 1000, make: (b, w, d, h) => {
      const side = [[0, 0.78], [0, 0.1], [0.05, 0.02], [0.14, 0], [0.34, 0.02], [0.48, 0.1], [0.58, 0.24], [0.68, 0.38], [0.84, 0.47], [0.97, 0.53], [1, 0.6], [1, 0.78]].map(([x, y]) => ({ x: x * w, y: y * d }));
      for (const [x, y] of [[0.1, 0.72], [0.9, 0.72], [0.16, 0.1]]) b.disc(w * x, d * y, Math.min(50, w * 0.04), 0, h * 0.6, 'dark');
      b.poly(side, h * 0.6, h * 0.97, 'dark');
      b.poly(side.map(p => ({ x: w * 0.04 + p.x * 0.92, y: d * 0.03 + p.y * 0.92 })), h * 0.97, h, 'dark');
      b(0, d * 0.78, w, d, h * 0.6, h * 0.72, 'dark');
      b(w * 0.06, d * 0.84, w * 0.94, d * 0.98, h * 0.72, h * 0.735, 'white');
      b(w * 0.06, d * 0.84, w * 0.94, d * 0.91, h * 0.735, h * 0.745, 'dark');
    },
  },
  drums: { group: '休閒', name: '爵士鼓', w: 1700, d: 1400, h: 1200, make: (b, w, d, h) => { const k = Math.min(w, d); for (const [x, y, r, z0, z1] of [[0.5, 0.62, 0.2, 0, 0.45], [0.28, 0.38, 0.12, 0.35, 0.5], [0.76, 0.4, 0.15, 0.1, 0.48], [0.4, 0.6, 0.1, 0.5, 0.68], [0.6, 0.6, 0.1, 0.5, 0.68]]) b.disc(w * x, d * y, k * r, h * z0, h * z1, r > 0.18 ? 'clay' : 'white'); for (const [x, y, r, z] of [[0.15, 0.5, 0.14, 0.72], [0.2, 0.84, 0.15, 0.92], [0.84, 0.8, 0.15, 0.95]]) { b.disc(w * x, d * y, 12, 0, h * z, 'metal'); b.disc(w * x, d * y, k * r, h * z, h * z + 10, 'metal'); } b.disc(w * 0.5, d * 0.16, k * 0.11, 0, h * 0.42, 'dark'); } },
  treadmill: { group: '休閒', name: '跑步機', w: 800, d: 1750, h: 1350, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.09, 'dark', 40); b(w * 0.16, d * 0.24, w * 0.84, d * 0.97, h * 0.09, h * 0.11, 'metal'); b(w * 0.08, 0, w * 0.92, d * 0.22, h * 0.09, h * 0.2, 'metal', 40); for (const x of [0.03, 0.9]) { b(w * x, d * 0.14, w * (x + 0.07), d * 0.2, h * 0.2, h * 0.9, 'dark'); b(w * x, d * 0.14, w * (x + 0.07), d * 0.45, h * 0.68, h * 0.72, 'dark'); } b(w * 0.03, d * 0.12, w * 0.97, d * 0.24, h * 0.86, h, 'dark', 20); } },
  spinBike: { group: '休閒', name: '飛輪車', w: 550, d: 1150, h: 1200, make: (b, w, d, h) => { b(0, 0, w, d * 0.06, 0, h * 0.06, 'dark'); b(0, d * 0.94, w, d, 0, h * 0.06, 'dark'); b(w * 0.44, d * 0.06, w * 0.56, d * 0.94, h * 0.02, h * 0.1, 'metal'); wheel(b, w * 0.5, d * 0.26, w * 0.14, d * 0.2); b(w * 0.45, d * 0.26, w * 0.55, d * 0.33, h * 0.35, h * 0.9, 'dark'); b(w * 0.08, d * 0.16, w * 0.92, d * 0.26, h * 0.9, h * 0.95, 'dark', 20); b(w * 0.45, d * 0.66, w * 0.55, d * 0.72, h * 0.1, h * 0.76, 'dark'); b(w * 0.3, d * 0.58, w * 0.7, d * 0.84, h * 0.76, h * 0.82, 'dark', 50); } },
  weights: { group: '休閒', name: '重訓椅', w: 1600, d: 1500, h: 1200, make: (b, w, d, h) => { for (const x of [0.28, 0.68]) b(w * x, d * 0.16, w * (x + 0.04), d * 0.24, 0, h * 0.9, 'dark'); b(w * 0.4, d * 0.1, w * 0.6, d * 0.95, h * 0.28, h * 0.38, 'dark', 40); b(w * 0.47, d * 0.2, w * 0.53, d * 0.9, 0, h * 0.28, 'metal'); b(0, d * 0.185, w, d * 0.215, h * 0.9, h * 0.93, 'metal'); for (const x of [0.03, 0.89]) b(w * x, d * 0.08, w * (x + 0.08), d * 0.32, h * 0.78, h * 1.05, 'dark'); } },
  yoga: { group: '休閒', name: '瑜珈墊', w: 610, d: 1830, h: 10, make: (b, w, d, h) => { b(0, 0, w, d, 0, h, 'felt'); b(w * 0.08, d * 0.03, w * 0.92, d * 0.97, h, h + 1, 'felt'); } },
  massage: { group: '休閒', name: '按摩椅', w: 800, d: 1600, h: 1150, make: (b, w, d, h) => { const a = w * 0.2; b(0, d * 0.22, a, d * 0.74, 0, h * 0.56, 'dark', 60); b(w - a, d * 0.22, w, d * 0.74, 0, h * 0.56, 'dark', 60); b(a, d * 0.25, w - a, d * 0.68, h * 0.1, h * 0.4, 'fabric', 30); b(a * 0.8, 0, w - a * 0.8, d * 0.28, h * 0.25, h, 'fabric', 70); b(a, d * 0.7, w - a, d, h * 0.08, h * 0.36, 'dark', 50); } },
  pool: { group: '休閒', name: '撞球桌', w: 2540, d: 1420, h: 800, make: (b, w, d, h) => { const t = Math.min(130, d * 0.09); legs(b, w, d, h * 0.75, t, 'wood', t); b(0, 0, w, d, h * 0.75, h * 0.97, 'wood', 30); b(t, t, w - t, d - t, h * 0.97, h, 'felt'); for (const x of [t, w / 2, w - t]) for (const y of [t, d - t]) b.disc(x, y, t * 0.45, h, h + 4, 'dark'); } },
  pingpong: { group: '休閒', name: '桌球桌', w: 2740, d: 1525, h: 760, make: (b, w, d, h) => { legs(b, w, d, h - 30, 50, 'dark', Math.min(w, d) * 0.15); b(0, 0, w, d, h - 30, h, 'felt'); b(0, d / 2 - 2, w, d / 2 + 2, h, h + 1, 'white'); b(w / 2 - 8, 0, w / 2 + 8, d, h, h + 150, 'white'); } },
  mahjong: { group: '休閒', name: '麻將桌組', w: 1800, d: 1800, h: 760, make: (b, w, d, h) => { const k = Math.min(w, d) * 0.25; for (const [x, y, a] of [[w / 2, k / 2, 0], [w - k / 2, d / 2, 90], [w / 2, d - k / 2, 180], [k / 2, d / 2, 270]]) chairParts(turned(b, x, y, a, k, k), k, k, h * 1.1); legs(turned(b, w / 2, d / 2, 0, w * 0.5, d * 0.5), w * 0.5, d * 0.5, h - 60, 50, 'wood'); b(w * 0.25, d * 0.25, w * 0.75, d * 0.75, h - 60, h, 'wood', 20); b(w * 0.29, d * 0.29, w * 0.71, d * 0.71, h, h + 3, 'felt'); } },
  fish: { group: '休閒', name: '魚缸', w: 1200, d: 450, h: 1350, tag: true, make: (b, w, d, h) => { cabinet(600, 'dark', 'wood')(b, w, d, h * 0.55); b(10, 10, w - 10, d - 32, h * 0.55, h * 0.58, 'stone'); b(0, 0, w, d - 22, h * 0.58, h * 0.95, 'glass'); b(0, 0, w, d - 22, h * 0.95, h, 'dark'); } },
  catTree: { group: '休閒', name: '貓跳台', w: 600, d: 500, h: 1600, make: (b, w, d, h) => { b(0, 0, w, d, 0, 40, 'linen', 20); for (const [x, y, z] of [[0.2, 0.25, 0.98], [0.8, 0.3, 0.68], [0.5, 0.8, 0.38]]) b.disc(w * x, d * y, Math.min(w, d) * 0.07, 40, h * z, 'wood'); b(w * 0.5, 0, w, d * 0.6, h * 0.66, h * 0.69, 'linen', 30); b(w * 0.25, d * 0.55, w * 0.8, d, h * 0.36, h * 0.39, 'linen', 30); b(0, 0, w * 0.5, d * 0.6, h * 0.94, h, 'linen', 'round'); } },
  petBed: { group: '休閒', name: '寵物床', w: 700, d: 550, h: 180, make: (b, w, d, h) => { b(0, 0, w, d, 0, h, 'fabric', 150); b(w * 0.14, d * 0.16, w * 0.86, d * 0.9, h, h + 4, 'linen', 110); } },
  litter: { group: '休閒', name: '貓砂盆', w: 450, d: 600, h: 400, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h, 'white', 60); b(w * 0.14, d * 0.45, w * 0.86, d * 0.92, h, h + 4, 'stone', 50); } },

  outSet: { group: '戶外', name: '戶外桌椅組', w: 1800, d: 1800, h: 720, circle: true, make: roundSet(4) },
  parasol: { group: '戶外', name: '陽傘', w: 2700, d: 2700, h: 2500, circle: true, make: (b, w, d, h) => { b.disc(w / 2, d / 2, Math.min(250, w * 0.1), 0, 80, 'stone'); b.disc(w / 2, d / 2, 25, 80, h * 0.86, 'metal'); for (const [k, z0, z1] of [[1, 0.84, 0.88], [0.72, 0.88, 0.92], [0.44, 0.92, 0.96], [0.18, 0.96, 1]]) b(w * (0.5 - k / 2), d * (0.5 - k / 2), w * (0.5 + k / 2), d * (0.5 + k / 2), h * z0, h * z1, 'linen', 'round'); } },
  sunbed: { group: '戶外', name: '躺椅', w: 700, d: 1900, h: 800, make: (b, w, d, h) => { legs(b, w, d, h * 0.38, 50, 'wood', 30); b(0, d * 0.34, w, d, h * 0.38, h * 0.52, 'linen', 30); const L = d * 0.34, up = h * 0.4; b.poly([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: L }, { x: 0, y: L }], h * 0.38 + up / 2, h * 0.52 + up / 2, 'linen', { tilt: { x: 0, y: -up / L } }); b(w * 0.18, d * 0.03, w * 0.82, d * 0.14, h * 0.86, h, 'white', 40); } },
  parkBench: { group: '戶外', name: '公園椅', w: 1500, d: 600, h: 850, make: (b, w, d, h) => { const s = h * 0.5; for (const x of [0.06, 0.88]) b(w * x, d * 0.1, w * (x + 0.06), d * 0.95, 0, s - 40, 'dark'); for (let i = 0; i < 4; i++) b(0, d * (0.2 + i * 0.2), w, d * (0.2 + i * 0.2) + d * 0.16, s - 40, s, 'wood'); for (const z of [0.66, 0.88]) b(0, d * 0.04, w, d * 0.1, h * z, h * (z + 0.12), 'wood'); for (const x of [0.06, 0.88]) b(w * x, 0, w * (x + 0.06), d * 0.04, s, h, 'dark'); } },
  swing: { group: '戶外', name: '鞦韆椅', w: 1900, d: 1200, h: 1900, make: (b, w, d, h) => { for (const x of [0, w - 50]) { b(x, 0, x + 50, 60, 0, h * 0.94, 'metal'); b(x, d - 60, x + 50, d, 0, h * 0.94, 'metal'); } b(0, 0, w, d, h * 0.94, h, 'linen'); b(w * 0.12, d * 0.3, w * 0.88, d * 0.78, h * 0.22, h * 0.28, 'cushion', 30); b(w * 0.12, d * 0.22, w * 0.88, d * 0.3, h * 0.28, h * 0.5, 'cushion'); } },
  bbq: { group: '戶外', name: '烤肉架', w: 1200, d: 600, h: 1100, make: (b, w, d, h) => { b(w * 0.22, d * 0.1, w * 0.78, d * 0.9, h * 0.08, h * 0.62, 'dark'); for (const x of [0, w * 0.8]) b(x, d * 0.12, x + w * 0.2, d * 0.88, h * 0.72, h * 0.75, 'wood'); b(w * 0.2, 0, w * 0.8, d, h * 0.62, h * 0.78, 'metal'); b(w * 0.22, d * 0.04, w * 0.78, d * 0.8, h * 0.78, h, 'dark', 60); b(w * 0.35, d * 0.8, w * 0.65, d * 0.87, h * 0.86, h * 0.89, 'metal'); } },
  airer: { group: '戶外', name: '曬衣架', w: 1600, d: 600, h: 1500, make: (b, w, d, h) => { legs(b, w, d, h, 30, 'metal'); b(30, d * 0.2, w - 30, d * 0.24, h - 25, h, 'metal'); b(30, d * 0.76, w - 30, d * 0.8, h - 25, h, 'metal'); for (let i = 0; i < 4; i++) { const x = w * (0.14 + i * 0.2), y = i % 2 ? d * 0.76 : d * 0.2; b(x, y - 5, x + w * 0.13, y + d * 0.04 + 5, h * 0.45, h - 20, (['linen', 'fabric', 'white', 'water'] as const)[i]); } } },
  poles: { group: '戶外', name: '升降曬衣桿', w: 2000, d: 700, h: 300, z: 2100, tag: true, make: (b, w, d, h) => { b(w * 0.3, d * 0.3, w * 0.7, d * 0.7, h * 0.8, h, 'white'); for (const y of [0, d / 2 - 15, d - 30]) b(0, y, w, y + 30, 0, h * 0.12, 'metal'); for (const x of [0.32, 0.66]) b(w * x, 0, w * (x + 0.02), d, h * 0.12, h * 0.2, 'metal'); for (const x of [0.32, 0.66]) b(w * x, d * 0.48, w * (x + 0.02), d * 0.52, h * 0.2, h * 0.8, 'metal'); } },
  shrub: { group: '戶外', name: '灌木', w: 800, d: 800, h: 900, circle: true, make: (b, w, d, h) => crown(b, w, d, -h * 0.1, h) },
  hedge: { group: '戶外', name: '樹籬', w: 2000, d: 500, h: 1200, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.94, 'green', 60); const n = Math.max(2, Math.round(w / 400)); for (let i = 0; i < n; i++) b(w * i / n + 20, d * 0.1, w * (i + 1) / n - 20, d * 0.9, h * 0.94, h, 'green', 'round'); } },
  tree: { group: '戶外', name: '樹', w: 3000, d: 3000, h: 4500, circle: true, make: (b, w, d, h) => { b.disc(w / 2, d / 2, w * 0.05, 0, h * 0.5, 'wood'); crown(b, w, d, h * 0.35, h); } },
  flowers: { group: '戶外', name: '花槽', w: 1200, d: 400, h: 500, make: (b, w, d, h) => { b(0, 0, w, d, 0, h * 0.6, 'stone'); b(w * 0.03, d * 0.1, w * 0.97, d * 0.9, h * 0.6, h * 0.64, 'wood'); const n = Math.max(2, Math.round(w / 250)), r = Math.min(d * 0.4, w / n * 0.46); for (let i = 0; i < n; i++) { const x = w * (i + 0.5) / n; b.disc(x, d / 2, r, h * 0.64, h * 0.9, 'green'); b.disc(x, d / 2, r * 0.4, h * 0.9, h, i % 2 ? 'clay' : 'white'); } } },
  bike: { group: '戶外', name: '腳踏車', w: 600, d: 1750, h: 1050, make: (b, w, d, h) => { const r = Math.min(d * 0.19, h * 0.33); for (const y of [r, d - r]) wheel(b, w / 2, y, w * 0.07, r); b(w * 0.46, d * 0.24, w * 0.54, d * 0.74, h * 0.52, h * 0.58, 'clay'); b(w * 0.46, d * 0.34, w * 0.54, d * 0.38, h * 0.58, h * 0.86, 'metal'); b(w * 0.34, d * 0.27, w * 0.66, d * 0.42, h * 0.86, h * 0.92, 'dark', 40); b(w * 0.46, d * 0.7, w * 0.54, d * 0.74, h * 0.58, h * 0.95, 'metal'); b(0, d * 0.69, w, d * 0.73, h * 0.95, h, 'dark'); } },
  scooter: { group: '戶外', name: '機車', w: 700, d: 1850, h: 1150, make: (b, w, d, h) => { const r = Math.min(d * 0.13, h * 0.22); for (const y of [r, d - r]) wheel(b, w / 2, y, w * 0.16, r); b(w * 0.24, d * 0.12, w * 0.76, d * 0.5, h * 0.3, h * 0.6, 'clay', 60); b(w * 0.28, d * 0.5, w * 0.72, d * 0.74, h * 0.2, h * 0.27, 'dark'); b(w * 0.2, d * 0.74, w * 0.8, d * 0.84, h * 0.2, h * 0.84, 'clay', 30); b(w * 0.26, d * 0.1, w * 0.74, d * 0.52, h * 0.6, h * 0.7, 'dark', 60); b(0, d * 0.73, w, d * 0.77, h * 0.84, h * 0.88, 'dark'); b(w * 0.34, d * 0.76, w * 0.66, d * 0.84, h * 0.84, h * 0.94, 'dark'); } },
  car: { group: '戶外', name: '汽車', w: 1800, d: 4600, h: 1450, make: car(0.16, 0.26) },
  suv: { group: '戶外', name: '休旅車', w: 1900, d: 4750, h: 1750, make: car(0.04, 0.07) },
  swim: { group: '戶外', name: '泳池', w: 3500, d: 7000, h: 60, tag: true, make: (b, w, d, h) => { b(0, 0, w, d, 0, h, 'stone', 60); const t = Math.min(300, w * 0.1); b(t, t, w - t, d - t, h, h + 4, 'water', 40); for (let i = 0; i < 3; i++) b(t, t + i * 130, t + w * 0.25, t + (i + 1) * 130, h + 4, h + 6, 'white'); } },
  tank: { group: '戶外', name: '水塔', w: 1200, d: 1200, h: 1700, circle: true, tag: true, make: (b, w, d, h) => { b(w * 0.1, d * 0.1, w * 0.9, d * 0.9, 0, h * 0.15, 'dark', 'round'); b(0, 0, w, d, h * 0.15, h * 0.88, 'metal', 'round'); b(w * 0.12, d * 0.12, w * 0.88, d * 0.88, h * 0.88, h * 0.96, 'metal', 'round'); b(w * 0.34, d * 0.34, w * 0.66, d * 0.66, h * 0.96, h, 'metal', 'round'); } },
  fence: { group: '戶外', name: '圍籬', w: 2000, d: 80, h: 1200, make: (b, w, d, h) => { for (const z of [0.2, 0.75]) b(0, 0, w, d * 0.5, h * z, h * (z + 0.07), 'wood'); const n = Math.max(2, Math.round(w / 160)); for (let i = 0; i < n; i++) b(w * (i + 0.15) / n, d * 0.5, w * (i + 0.85) / n, d, 0, h, 'wood'); } },

  stair: { ...stair('straight', 900, 4160), name: '直梯' },
  stairMid: { ...stair('mid', 900, 4800), name: '直梯＋平台' },
  stairL: { ...stair('L', 2980, 2720, { hollow: true }), name: 'L 型梯' },
  stairLfan: { ...stair('Lfan', 2720, 2460, { hollow: true }), name: 'L 型扇形梯' },
  stairU: { ...stair('U', 1900, 2980), name: '折返梯' },
  stairUfan: { ...stair('Ufan', 1900, 2200), name: '折返扇形梯' },
  stairC: { ...stair('C', 2840, 2200, { hollow: true }), name: '三折梯' },
  stairArc: { ...stair('arc', 3100, 3100, { hollow: true }), name: '弧形梯' },
  stairSpiral: { ...stair('spiral', 1600, 1600, { circle: true, spin: true }), name: '旋轉梯' },
  ladder: {
    group: '樓梯', name: '閣樓爬梯', w: 500, d: 1000, h: 2400, climb: true, hLabel: '樓高', make: (b, w, d, h) => {
      const t = Math.min(40, w * 0.1), n = Math.max(3, Math.round(h / 270)), tilt = { x: 0, y: -h / d };
      for (const x of [0, w - t]) b.poly([{ x, y: 0 }, { x: x + t, y: 0 }, { x: x + t, y: d }, { x, y: d }], h / 2 - 60, h / 2 + 60, 'wood', { tilt });
      for (let i = 1; i < n; i++) { const y = d * (1 - i / n); b(t, Math.max(0, y - 50), w - t, y + 50, h * i / n - 15, h * i / n + 15, 'wood'); }
    },
  },
  ramp: {
    group: '樓梯', name: '坡道', w: 1000, d: 2400, h: 200, tag: true, make: (b, w, d, h) => {
      const all = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }], tilt = { x: 0, y: -h / d };
      b.poly(all, h / 2 - 30, h / 2, 'stone', { tilt });
      for (const x of [0, w - 40]) b.poly([{ x, y: 0 }, { x: x + 40, y: 0 }, { x: x + 40, y: d }, { x, y: d }], h / 2 + 850, h / 2 + 900, 'metal', { tilt });
      const n = Math.max(2, Math.round(d / 800)); for (let i = 0; i <= n; i++) for (const x of [5, w - 35]) { const y = Math.min(d - 30, d * i / n); b(x, y, x + 30, y + 30, 0, h * (1 - y / d) + 850, 'metal'); }
    },
  },
  platform: { group: '樓梯', name: '踏階', w: 1000, d: 600, h: 300, make: (b, w, d, h) => { b(0, 0, w, d, 0, h / 2, 'stone'); b(0, 0, w, d / 2, h / 2, h, 'stone'); } },
  elevator: {
    group: '樓梯', name: '電梯', w: 1600, d: 1600, h: 2800, tag: true, hLabel: '樓高', make: (b, w, d, h) => {
      const t = Math.min(120, w * 0.08), o = w * 0.25;
      b(0, 0, w, t, 0, h, 'stone'); b(0, t, t, d, 0, h, 'stone'); b(w - t, t, w, d, 0, h, 'stone');
      b(t, d - t, o, d, 0, h, 'stone'); b(w - o, d - t, w - t, d, 0, h, 'stone'); b(o, d - t, w - o, d, h * 0.78, h, 'stone');
      b(t * 1.6, t * 1.6, w - t * 1.6, d - t * 1.5, 0, 40, 'metal');
      b(o, d - t * 0.7, w / 2 - 3, d - t * 0.35, 0, h * 0.78, 'metal'); b(w / 2 + 3, d - t * 0.7, w - o, d - t * 0.35, 0, h * 0.78, 'metal');
    },
  },
} satisfies Record<string, Item>;
