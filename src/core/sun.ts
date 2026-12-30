/** 地點只影響太陽角度，都用台灣時間（UTC+8） */
export const PLACES = {
  taipei: { name: '台北', lat: 25.04, lon: 121.56 },
  taichung: { name: '台中', lat: 24.15, lon: 120.67 },
  tainan: { name: '台南', lat: 22.99, lon: 120.2 },
  kaohsiung: { name: '高雄', lat: 22.63, lon: 120.3 },
  hualien: { name: '花蓮', lat: 23.98, lon: 121.6 },
};
export type PlaceId = keyof typeof PLACES;
export interface SunSettings { on: boolean; date: string; minutes: number; place: PlaceId; roof: boolean }
export const SEASONS: [string, string][] = [['03-21', '春分'], ['06-21', '夏至'], ['09-23', '秋分'], ['12-22', '冬至']];

const DEG = Math.PI / 180;

/** 太陽高度與方位（度；方位從正北順時針）。NOAA 簡式，誤差約半度以內 */
export function sunAt(date: string, minutes: number, place: { lat: number; lon: number }): { alt: number; az: number } {
  const [y, m, d] = date.split('-').map(Number), day = (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5;
  const g = (2 * Math.PI / 365) * (day + (minutes / 60 - 12) / 24), { sin, cos } = Math;
  const eq = 229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g) - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g));
  const dec = 0.006918 - 0.399912 * cos(g) + 0.070257 * sin(g) - 0.006758 * cos(2 * g) + 0.000907 * sin(2 * g) - 0.002697 * cos(3 * g) + 0.00148 * sin(3 * g);
  const ha = ((minutes + eq + 4 * place.lon - 480) / 4 - 180) * DEG, lat = place.lat * DEG;
  const alt = Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(ha));
  const az = Math.atan2(-cos(dec) * sin(ha), sin(dec) * cos(lat) - cos(dec) * sin(lat) * cos(ha));
  return { alt: alt / DEG, az: (az / DEG + 360) % 360 };
}

/** 日出、日落（當天第幾分鐘） */
export function sunTimes(date: string, place: { lat: number; lon: number }): { rise: number; set: number } {
  const up = (t: number) => sunAt(date, t, place).alt > -0.833;
  let rise = 0, set = 1439;
  while (rise < 720 && !up(rise)) rise++;
  while (set > 720 && !up(set)) set--;
  return { rise, set };
}

const NAMES = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
export const compassName = (az: number) => NAMES[Math.round((((az % 360) + 360) % 360) / 45) % 8];
export const clock = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.round(t % 60)).padStart(2, '0')}`;
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** 平面方向（從圖面上方順時針的角度）→ 3D 的水平向量 */
export const heading = (deg: number) => ({ x: Math.sin(deg * DEG), z: -Math.cos(deg * DEG) });
