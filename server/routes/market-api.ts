import { archiveSchema, categories } from '../../src/lib/archive-data.ts';
import {
  archiveGroup,
  defaultDirectoryGroups,
  directoryGroupsSchema,
} from '../../src/lib/directory-groups.ts';
import { admin } from '../auth.ts';
import { json } from '../http.ts';
async function directoryConfig(env: any) {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS directory_config (id INTEGER PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL)',
  ).run();
  await env.DB.prepare('INSERT OR IGNORE INTO directory_config(id,data,revision) VALUES(1,?,0)')
    .bind(JSON.stringify(defaultDirectoryGroups))
    .run();
  const row = await env.DB.prepare('SELECT data,revision FROM directory_config WHERE id=1').first();
  return { groups: directoryGroupsSchema.parse(JSON.parse(row.data)), revision: row.revision };
}

export async function marketApi(req: Request, env: any, url: URL): Promise<Response | null> {
  const p = url.pathname;
  if (p === '/market/api/directory-groups') {
    if (req.method === 'GET') return json(await directoryConfig(env));
    if (req.method !== 'PUT') return json({ error: 'Method not allowed' }, 405);
    if (!(await admin(req, env))) return json({ error: '只有站长可以管理公共分组。' }, 403);
    const raw = await req.text();
    if (raw.length > 30000) return json({ error: '请求过大' }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: '格式错误' }, 400);
    }
    const result = directoryGroupsSchema.safeParse(body?.groups);
    if (!result.success || !Number.isSafeInteger(body?.revision))
      return json({ error: '分组名称须为 1–60 字符，不能重复，且须保留其他分组。' }, 400);
    await directoryConfig(env);
    const changed = await env.DB.prepare(
      'UPDATE directory_config SET data=?,revision=revision+1 WHERE id=1 AND revision=? RETURNING revision',
    )
      .bind(JSON.stringify(result.data), body.revision)
      .first();
    if (!changed) return json({ error: '分组已被修改，请刷新目录后重试。' }, 409);
    return json({ groups: result.data, revision: changed.revision });
  }
  if (p === '/market/api/archives/move') {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (!(await admin(req, env))) return json({ error: '只有站长可以移动公共档案。' }, 403);
    const raw = await req.text();
    if (raw.length > 150000) return json({ error: '请求过大' }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: '格式错误' }, 400);
    }
    const ids = body?.ids;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 1000 ||
      ids.some((id) => typeof id !== 'string' || !id || id.length > 100) ||
      new Set(ids).size !== ids.length
    )
      return json({ error: '请选择有效的档案，单次最多 1000 个' }, 400);
    const config = await directoryConfig(env);
    if (!config.groups.some((g) => g.id === body.groupId))
      return json({ error: '目标分组不存在，请刷新目录' }, 409);
    const all = await env.DB.prepare(
      'SELECT data,updated_at FROM archives ORDER BY updated_at DESC',
    ).all();
    const known = new Set(all.results.map((r: any) => JSON.parse(r.data).id));
    if (ids.some((id) => !known.has(id))) return json({ error: '部分档案已删除，请刷新目录' }, 409);
    await env.DB.batch(
      ids.map((id) =>
        env.DB.prepare(
          "UPDATE archives SET data=json_set(json_remove(data,'$.sortOrder'),'$.directoryGroup',?) WHERE id=?",
        ).bind(body.groupId, id),
      ),
    );
    return json({ ok: true });
  }
  if (p === '/market/api/archives/order') {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (!(await admin(req, env))) return json({ error: '只有站长可以排序公共档案。' }, 403);
    const raw = await req.text();
    if (raw.length > 500000) return json({ error: '请求过大' }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: '请求格式错误' }, 400);
    }
    const ids = body?.ids;
    if (
      !(typeof body?.groupId === 'string' || categories.includes(body?.category)) ||
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 1000 ||
      ids.some((id: any) => typeof id !== 'string' || !id.length || id.length > 100) ||
      new Set(ids).size !== ids.length
    )
      return json({ error: '排序数据无效' }, 400);
    const existing = await env.DB.prepare(
      'SELECT data,updated_at FROM archives ORDER BY updated_at DESC',
    ).all();
    const config = body.groupId ? await directoryConfig(env) : null;
    if (config && !config.groups.some((g) => g.id === body.groupId))
      return json({ error: '分组不存在' }, 409);
    const items = existing.results
      .map((r: any) => archiveSchema.parse(JSON.parse(r.data)))
      .filter((a: any) =>
        config ? archiveGroup(a, config.groups) === body.groupId : a.category === body.category,
      );
    if (items.length !== ids.length || items.some((a: any) => !ids.includes(a.id)))
      return json({ error: '目录已变更，请刷新后重新排序。' }, 409);
    await env.DB.batch(
      ids.map((id: string, index: number) =>
        env.DB.prepare("UPDATE archives SET data=json_set(data,'$.sortOrder',?) WHERE id=?").bind(
          index,
          id,
        ),
      ),
    );
    return json({ ok: true });
  }
  if (p === '/market/api/archives') {
    const isAdmin = await admin(req, env);
    if (req.method === 'GET') {
      const r = await env.DB.prepare(
        'SELECT data,updated_at FROM archives ORDER BY updated_at DESC',
      ).all();
      return json({
        isAdmin,
        archives: r.results.map((a: any) =>
          archiveSchema.parse({ ...JSON.parse(a.data), updatedAt: a.updated_at }),
        ),
      });
    }
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method))
      return json({ error: 'Method not allowed' }, 405);
    if (!isAdmin) return json({ error: '只有站长可以修改公共档案，请保存本地副本。' }, 403);
    const raw = await req.text();
    if (raw.length > 500000) return json({ error: '档案过大' }, 413);
    if (req.method === 'DELETE' || req.method === 'PATCH') {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return json({ error: '请求格式错误' }, 400);
      }
      if (typeof body?.id !== 'string' || !body.id || body.id.length > 100)
        return json({ error: '档案编号无效' }, 400);
      if (req.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM archives WHERE id=?').bind(body.id).run();
        return json({ ok: true });
      }
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 150)
        return json({ error: '名称须为 1–150 个字符' }, 400);
      const found = await env.DB.prepare('SELECT data FROM archives WHERE id=?')
        .bind(body.id)
        .first();
      if (!found) return json({ error: '档案不存在，请刷新目录' }, 404);
      await env.DB.prepare(
        "UPDATE archives SET title=?,data=json_set(data,'$.title',?),updated_at=? WHERE id=?",
      )
        .bind(body.title.trim(), body.title.trim(), Date.now(), body.id)
        .run();
      return json({ ok: true });
    }
    let a;
    try {
      a = archiveSchema.safeParse(JSON.parse(raw));
    } catch {
      return json({ error: '档案格式错误' }, 400);
    }
    if (!a.success) return json({ error: '档案格式错误' }, 400);
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO archives(id,title,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,data=excluded.data,updated_at=excluded.updated_at',
    )
      .bind(a.data.id, a.data.title, JSON.stringify(a.data), now)
      .run();
    return json({ ...a.data, updatedAt: now });
  }

  return null;
}
