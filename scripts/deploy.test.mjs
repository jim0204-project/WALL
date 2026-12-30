import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { configFor, database, isWanted } from './deploy.mjs';

it('新帳號第一次部署會建立資料庫，之後沿用', () => {
  const dbs = [{ name: 'other', uuid: 'x' }], calls = [];
  const run = a => { calls.push(a[1]); if (a[1] === 'create') dbs.push({ name: a[2], uuid: 'new-id' }); return `提示文字\n${JSON.stringify(dbs)}`; };
  expect(database(run)).toBe('new-id');
  expect(database(run)).toBe('new-id');
  expect(calls).toEqual(['list', 'create', 'list', 'list']);
});
it('只換掉資料庫編號，其他設定不變', () => {
  const text = readFileSync('wrangler.jsonc', 'utf8'), c = JSON.parse(configFor(text, 'abc'));
  expect(c.d1_databases[0].database_id).toBe('abc');
  expect({ ...c, d1_databases: 0 }).toEqual({ ...JSON.parse(text), d1_databases: 0 });
});
it('只有別人的倉庫才會請使用者決定更新', () => {
  const text = readFileSync('wrangler.jsonc', 'utf8');
  expect(JSON.parse(configFor(text, 'a', 'jim0204-project/WALL')).vars).toBeUndefined();
  expect(JSON.parse(configFor(text, 'a', 'friend/WALL')).vars.SITE_REPO).toBe('friend/WALL');
});
it('按過更新且在一天內才部署', () => {
  const now = 1e12;
  expect(isWanted(JSON.stringify({ at: now - 1000 }), now)).toBe(true);
  expect(isWanted(JSON.stringify({ at: now - 25 * 3600e3 }), now)).toBe(false);
  for (const v of [undefined, '', 'x', '{}']) expect(isWanted(v, now)).toBe(false);
});
