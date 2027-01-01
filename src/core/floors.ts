import { emptyPlan, type Floor, type Plan } from './types';

/** 每層各有一份的內容；其餘（北方方位、樓層清單）整張圖共用 */
const OWN = ['nodes', 'walls', 'columns', 'beams', 'dims', 'labels', 'openings', 'furniture', 'underlay', 'floorName'] as const;
const own = (plan: Plan): Plan => Object.fromEntries(OWN.filter(k => plan[k] !== undefined).map(k => [k, plan[k]])) as unknown as Plan;
const shared = (plan: Plan): Partial<Plan> => Object.fromEntries(Object.entries(plan).filter(([k]) => !(OWN as readonly string[]).includes(k) && k !== 'level' && k !== 'floors'));

export const levelOf = (plan: Plan) => plan.level ?? 0;
/** 所有樓層，由下往上 */
export const floorsOf = (plan: Plan): Floor[] => [{ level: levelOf(plan), plan }, ...(plan.floors ?? [])].sort((a, b) => a.level - b.level);
export const floorAt = (plan: Plan, level: number) => floorsOf(plan).find(f => f.level === level)?.plan;
/** 畫這一層時墊在底下參考的樓層：地面以上看樓下，地下室看樓上 */
export const guideOf = (plan: Plan) => { const l = levelOf(plan), side = l < 0 ? 1 : -1; return floorAt(plan, l + side) ?? floorAt(plan, l - side); };
export const floorName = (level: number, name?: string) => name || (level < 0 ? `B${-level}` : `${level + 1}F`);

/** 把清單組回一張圖，level 那一層為編輯中 */
function build(from: Plan, floors: Floor[], level: number): Plan {
  const rest = floors.filter(f => f.level !== level).sort((a, b) => a.level - b.level).map(f => ({ level: f.level, plan: own(f.plan) }));
  return { ...shared(from), ...emptyPlan(), ...own(floors.find(f => f.level === level)!.plan), ...(level ? { level } : {}), ...(rest.length ? { floors: rest } : {}) };
}
/** 切換到另一層；沒有那一層就留在原地 */
export const goFloor = (plan: Plan, level: number): Plan => (level === levelOf(plan) || !floorAt(plan, level) ? plan : build(plan, floorsOf(plan), level));
/** 存檔、同步用的樣子：最外層固定是 1 樓，切換樓層不會被當成修改 */
export const toBase = (plan: Plan): Plan => goFloor(plan, 0);

/** 在最上面或最下面加一層並切換過去。copy 為真時沿用目前這層的牆、門窗、柱、樑 */
export function addFloor(plan: Plan, side: 1 | -1, copy: boolean): Plan {
  const all = floorsOf(plan), level = side > 0 ? all.at(-1)!.level + 1 : all[0].level - 1;
  const { nodes, walls, openings, columns, beams } = plan;
  return build(plan, [...all, { level, plan: { ...emptyPlan(), ...(copy ? { nodes, walls, openings, columns, beams } : {}) } }], level);
}
/** 刪除一層，其他樓層往 1 樓靠攏，編輯中的那一層盡量不變 */
export function removeFloor(plan: Plan, level: number): Plan {
  const all = floorsOf(plan), rest = all.filter(f => f.level !== level);
  if (rest.length === all.length || !rest.length) return plan;
  const up = level > 0 || (level === 0 && rest.some(f => f.level > 0));
  const move = (l: number) => (up ? (l > level ? l - 1 : l) : l < level || level === 0 ? l + 1 : l);
  const now = levelOf(plan), next = now === level ? rest.reduce((a, b) => (Math.abs(b.level - level) < Math.abs(a.level - level) ? b : a)).level : now;
  return build(plan, rest.map(f => ({ ...f, level: move(f.level) })), move(next));
}

/** 樓高：這一層最高的牆或柱 */
export const storey = (plan: Plan, fallback = 3000) => Math.max(0, ...plan.walls.map(w => w.height), ...plan.columns.map(c => c.height)) || fallback;
