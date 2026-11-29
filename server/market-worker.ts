import { fallbackDictionary } from '../src/data/trade-dictionary.ts';
import { json } from './http.ts';
import { marketAssets } from './routes/assets.ts';
import { authRoutes } from './routes/auth-routes.ts';
import { marketApi } from './routes/market-api.ts';

export default {
  async fetch(req: Request, env: any): Promise<Response> {
    const url = new URL(req.url),
      p = url.pathname;
    if (p === '/') return Response.redirect(url.origin + '/market/' + url.search, 308);
    if (p !== '/market' && !p.startsWith('/market/')) return new Response('Not found', { status: 404 });
    try {
      if (p === '/market/api/trade-stats' && req.method === 'GET')
        return json({
          names: fallbackDictionary,
          source: 'uploaded',
          count: Object.keys(fallbackDictionary).length,
        });
      if (!['GET', 'HEAD'].includes(req.method) && req.headers.get('origin') !== url.origin)
        return json({ error: '无效来源' }, 403);
      const authResponse = await authRoutes(req, env, url);
      if (authResponse) return authResponse;
      const apiResponse = await marketApi(req, env, url);
      if (apiResponse) return apiResponse;
      return await marketAssets(req, env, url);
    } catch {
      return json({ error: '服务暂时不可用，请导出本地备份并稍后重试。' }, 503);
    }
  },
};
