import { describe, expect, it } from 'vitest';
import { compassName, heading, PLACES, sunAt, sunTimes } from './sun';

const near = (a: number, b: number, tol: number) => expect(Math.abs(a - b), `${a} 應接近 ${b}`).toBeLessThanOrEqual(tol);
const tp = PLACES.taipei;

describe('太陽位置', () => {
  it('正午高度符合 90 − 緯度 ± 23.44', () => {
    const noon = (d: string) => Math.max(...Array.from({ length: 120 }, (_, i) => sunAt(d, 660 + i, tp).alt));
    near(noon('2026-12-22'), 90 - tp.lat - 23.44, 0.2);
    near(noon('2026-06-21'), 90 - tp.lat + 23.44, 0.2);
    near(noon('2026-03-21'), 90 - tp.lat, 0.6);
  });
  it('台北冬至約 06:35 日出、17:09 日落；夏至約 05:04、18:47', () => {
    const w = sunTimes('2026-12-22', tp), s = sunTimes('2026-06-21', tp);
    near(w.rise, 395, 4); near(w.set, 1029, 4);
    near(s.rise, 304, 4); near(s.set, 1127, 4);
  });
  it('早上在東、下午在西；冬天偏南', () => {
    expect(compassName(sunAt('2026-03-21', 400, tp).az)).toBe('東');
    expect(compassName(sunAt('2026-03-21', 1060, tp).az)).toBe('西');
    expect(compassName(sunAt('2026-12-22', 720, tp).az)).toBe('南');
    expect(compassName(sunAt('2026-12-22', 420, tp).az)).toBe('東南');
  });
  it('圖面方向：0 度朝圖面上方（-z），90 度朝右', () => {
    near(heading(0).z, -1, 1e-9); near(heading(90).x, 1, 1e-9);
  });
});
