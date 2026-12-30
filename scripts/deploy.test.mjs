import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { configFor, database } from './deploy.mjs';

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
