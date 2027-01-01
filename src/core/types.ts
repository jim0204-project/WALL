import type { Lang } from './i18n';
import type { SunSettings } from './sun';

// 所有座標與尺寸一律以公釐儲存；y 軸向下（與螢幕相同）
export interface Pt { x: number; y: number }
export interface Node extends Pt { id: string }
/** dim：尺寸線離牆心多遠（a→b 的 (-dy, dx) 側為正）；沒有就自動放 */
export interface Wall { id: string; a: string; b: string; thickness: number; height: number; dim?: number }
export interface Column extends Pt {
  id: string; shape: 'rect' | 'round'; w: number; d: number; rot: number; height: number;
  /** 文字拉離預設位置的距離 */
  tag?: Pt;
}
export interface Beam { id: string; p1: Pt; p2: Pt; width: number; depth: number; bottom: number; tag?: Pt }
/** 門窗：依附在牆上，t 為中心點沿牆 a→b 的比例；flip 0–3 為開向 */
export interface Opening { id: string; wall: string; t: number; kind: 'door' | 'window'; width: number; height: number; sill: number; flip: number }
/** 傢俱與樓梯：x、y 為中心，w 為總寬；rot 為 0 時背面朝上 */
export interface Furniture extends Pt {
  id: string; kind: string; w: number; d: number; h: number; rot: number; flip?: boolean;
  /** 離地高；沒有就用那一種傢俱的預設 */
  z?: number;
  /** 樓梯的階數（沒有就依高度算）與轉彎樓梯的梯寬 */
  steps?: number; run?: number;
}
export interface Dim { id: string; p1: Pt; p2: Pt; off?: number }
/** 空間名稱：以點定位，落在哪個空間就屬於哪個空間 */
export interface RoomLabel extends Pt { id: string; name: string; /** 文字由使用者擺放 */ pin?: boolean }

/** 底圖的擺放方式；線條本身只存在匯入它的裝置上，以檔名對應 */
export interface Underlay extends Pt { name: string; scale: number; rot: number; opacity: number; hidden?: boolean; off?: string[] }

export interface Plan {
  nodes: Node[]; walls: Wall[]; columns: Column[]; beams: Beam[]; dims: Dim[]; labels: RoomLabel[]; openings: Opening[]; furniture: Furniture[]; underlay?: Underlay;
  /** 樓層名稱；沒有就是 1F、2F、B1 */
  floorName?: string;
  /** 目前畫的是第幾層：0 為 1 樓、1 為 2 樓、-1 為地下 1 樓。只在編輯時使用，存檔前會換回 1 樓，見 floors.ts */
  level?: number;
  /** 目前這一層以外的樓層。舊版 App 不認得，但會原樣留著 */
  floors?: Floor[];
  /** 正北方在圖面上的方向：從圖面上方順時針幾度；沒設定視為 0 */
  north?: number;
}
export interface Floor { level: number; plan: Plan }
export interface Project { id: string; name: string; updatedAt: number; plan: Plan }

export const emptyPlan = (): Plan => ({ nodes: [], walls: [], columns: [], beams: [], dims: [], labels: [], openings: [], furniture: [] });

export type LengthUnit = 'cm' | 'm' | 'chi' | 'mm';
export type AreaUnit = 'm2' | 'ping' | 'both';
export type LengthBasis = 'net' | 'center' | 'outer';
export type AreaBasis = 'net' | 'center';

export interface Settings {
  lang: Lang;
  lengthUnit: LengthUnit; areaUnit: AreaUnit;
  lengthDecimals: number; areaDecimals: number;
  lengthBasis: LengthBasis; areaBasis: AreaBasis;
  wallThickness: number; wallHeight: number;
  angleStep: number; grid: number;
  showDims: boolean; showAngles: boolean; showGrid: boolean;
  column: { shape: 'rect' | 'round'; w: number; d: number; height: number };
  beam: { width: number; depth: number; bottom: number };
  door: { width: number; height: number };
  window: { width: number; height: number; sill: number };
  /** 3D 的自然光；date 空白代表今天 */
  sun: SunSettings;
}

export const defaultSettings: Settings = {
  lang: 'zh',
  lengthUnit: 'cm', areaUnit: 'both', lengthDecimals: 1, areaDecimals: 2,
  lengthBasis: 'net', areaBasis: 'net',
  wallThickness: 150, wallHeight: 3000, angleStep: 15, grid: 100,
  showDims: true, showAngles: true, showGrid: true,
  column: { shape: 'rect', w: 600, d: 600, height: 3000 },
  beam: { width: 400, depth: 700, bottom: 2300 },
  door: { width: 900, height: 2100 },
  window: { width: 1200, height: 1200, sill: 900 },
  sun: { on: false, date: '', minutes: 600, place: 'taipei', roof: true },
};
