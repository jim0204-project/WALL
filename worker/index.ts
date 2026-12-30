/** SITE_REPO：自己架設的網站才有，指向他的 GitHub 倉庫 */
interface Env { DB: D1Database; ASSETS: Fetcher; SITE_REPO?: string }

const MAX_SPACES = 50, MAX_PROJECTS = 300, MAX_BYTES = 1_000_000;
const json = (v: unknown, status = 200) => Response.json(v, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status: number, error: string) => json({ error }, status);

async function sha256(s: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function api(req: Request, env: Env, path: string[]): Promise<Response> {
  // 同步碼是 26 個字元的亂數（130 位元），等同登入憑證
  const code = /^Bearer ([a-z2-7]{26})$/.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (!code) return fail(401, 'bad code');
  const space = await sha256(`wall:${code}`), db = env.DB, m = req.method, [res, id] = path;
  const known = await db.prepare('SELECT backup, backup_status FROM spaces WHERE id = ?').bind(space).first<{ backup: string | null; backup_status: string | null }>();

  if (res === 'space' && m === 'POST') {
    if (known) return json({ ok: true });
    const r = await db.prepare('INSERT INTO spaces (id, created_at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM spaces) < ?3')
      .bind(space, Date.now(), MAX_SPACES).run();
    return r.meta.changes ? json({ ok: true }) : fail(507, 'full');
  }
  if (!known) return fail(404, 'unknown space');

  if (res === 'space' && m === 'GET') return json({ ok: true });

  if (res === 'backup-config') {
    if (m === 'GET') return json({ config: known.backup && JSON.parse(known.backup), status: known.backup_status && JSON.parse(known.backup_status) });
    if (m === 'PUT') {
      const b = await req.json<any>();
      if (!['off', 'hour', 'day', 'week'].includes(b?.every) || !/^\d\d:\d\d$/.test(b?.time) || !Number.isInteger(b?.keep) || b.keep < 1 || b.keep > 999) return fail(400, 'bad config');
      await db.prepare('UPDATE spaces SET backup = ? WHERE id = ?').bind(JSON.stringify({ every: b.every, time: b.time, keep: b.keep }), space).run();
      return json({ ok: true });
    }
    if (m === 'POST') {
      const b = await req.json<any>();
      await db.prepare('UPDATE spaces SET backup_status = ? WHERE id = ?').bind(JSON.stringify({ at: Number(b?.at) || 0, count: Number(b?.count) || 0, ok: !!b?.ok }), space).run();
      return json({ ok: true });
    }
  }

  // 自己架設的網站：由使用者決定更新。這裡只留下記號，部署由他自己的 GitHub Actions 執行
  if (res === 'update') {
    if (!env.SITE_REPO) return json({ ask: false });
    if (m === 'GET') {
      const w = await db.prepare("SELECT value FROM site WHERE key = 'wanted'").first<{ value: string }>();
      return json({ ask: true, wanted: w && JSON.parse(w.value), page: `https://github.com/${env.SITE_REPO}/actions/workflows/deploy.yml` });
    }
    if (m === 'POST') {
      const b = await req.json<any>();
      if (!/^\d+\.\d+\.\d+$/.test(b?.version)) return fail(400, 'bad version');
      await db.prepare("INSERT INTO site (key, value) VALUES ('wanted', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ version: b.version, at: Date.now() })).run();
      return json({ ok: true });
    }
  }

  if (res === 'backup' && m === 'GET') {
    const r = await db.prepare('SELECT id, name, updated_at AS updatedAt, data FROM projects WHERE space = ? AND deleted = 0').bind(space).all();
    return json({ format: 'wall-backup', at: Date.now(), projects: r.results });
  }

  if (res === 'snapshots' && m === 'GET') {
    if (!id) {
      const r = await db.prepare('SELECT project, rev, day, name FROM snapshots WHERE space = ? ORDER BY day DESC, name LIMIT 300').bind(space).all();
      return json({ snapshots: r.results });
    }
    const r = await db.prepare('SELECT name, data FROM snapshots WHERE space = ? AND project = ? AND rev = ?').bind(space, id, Number(path[2])).first();
    return r ? json(r) : fail(404, 'not found');
  }

  if (res === 'projects') {
    if (!id && m === 'GET') {
      const r = await db.prepare('SELECT id, name, updated_at AS updatedAt, rev, deleted FROM projects WHERE space = ?').bind(space).all();
      return json({ projects: r.results });
    }
    if (!id || !/^[a-z0-9]{6,40}$/.test(id)) return fail(400, 'bad id');
    if (m === 'GET') {
      const r = await db.prepare('SELECT id, name, updated_at AS updatedAt, rev, deleted, data FROM projects WHERE space = ? AND id = ?').bind(space, id).first();
      return r ? json(r) : fail(404, 'not found');
    }
    if (m === 'PUT' || m === 'DELETE') {
      if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BYTES) return fail(413, 'too big');
      const text = await req.text();
      if (text.length > MAX_BYTES) return fail(413, 'too big');
      const b = JSON.parse(text), base = Number(b.baseRev) || 0;
      // rev 比對與寫入在同一個語句內完成，兩台裝置同時存檔也不會互相蓋掉
      let r: D1Result;
      if (m === 'DELETE') {
        r = await db.prepare('UPDATE projects SET deleted = 1, rev = rev + 1 WHERE space = ? AND id = ? AND rev = ?').bind(space, id, base).run();
      } else {
        const name = String(b.name ?? '').slice(0, 80), at = Number(b.updatedAt) || Date.now();
        if (typeof b.data !== 'string') return fail(400, 'bad data');
        r = base === 0
          ? await db.prepare(`INSERT INTO projects (space, id, name, updated_at, rev, data)
              SELECT ?1, ?2, ?3, ?4, 1, ?5 WHERE (SELECT COUNT(*) FROM projects WHERE space = ?1) < ?6 ON CONFLICT DO NOTHING`)
              .bind(space, id, name, at, b.data, MAX_PROJECTS).run()
          : await db.prepare('UPDATE projects SET name = ?, updated_at = ?, data = ?, deleted = 0, rev = rev + 1 WHERE space = ? AND id = ? AND rev = ?')
              .bind(name, at, b.data, space, id, base).run();
      }
      if (r.meta.changes) return json({ rev: base + 1 });
      const cur = await db.prepare('SELECT rev FROM projects WHERE space = ? AND id = ?').bind(space, id).first<{ rev: number }>();
      return cur ? json({ error: 'conflict', rev: cur.rev }, 409) : fail(m === 'DELETE' ? 404 : 507, 'full');
    }
  }
  return fail(404, 'not found');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await api(req, env, url.pathname.slice(5).split('/')); }
    catch (e) {
      if (e instanceof SyntaxError) return fail(400, 'bad json');
      console.error(e);
      return fail(500, 'server error');
    }
  },
  /** 每天台灣時間 03:15：有改過的專案各存一份快照，只留 30 天 */
  async scheduled(_c, env) {
    const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const old = new Date(Date.now() + 8 * 3600e3 - 30 * 86400e3).toISOString().slice(0, 10);
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO snapshots (space, project, rev, day, name, data) SELECT space, id, rev, ?, name, data FROM projects WHERE deleted = 0').bind(day),
      env.DB.prepare('DELETE FROM snapshots WHERE day < ?1 AND EXISTS (SELECT 1 FROM snapshots n WHERE n.space = snapshots.space AND n.project = snapshots.project AND n.rev > snapshots.rev)').bind(old),
    ]);
  },
} satisfies ExportedHandler<Env>;
