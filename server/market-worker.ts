import { fallbackDictionary } from '../src/data/trade-dictionary.ts';
import { json } from './http.ts';
import { marketAssets } from './routes/assets.ts';
import { authRoutes } from './routes/auth-routes.ts';
import { marketApi } from './routes/market-api.ts';

const LEGACY_ATLAS_API_PATHS = new Set([
  '/market/api/atlas-archives',
  '/market/api/atlas-archives/order',
  '/market/api/atlas-archives/move',
  '/market/api/atlas-directory-groups',
]);

async function handleLegacyAtlasApi(req: Request, env: any, url: URL): Promise<Response | null> {
  const p = url.pathname;
  if (!LEGACY_ATLAS_API_PATHS.has(p)) return null;
  const targetPath = '/atlas/api/' + p.slice('/market/api/'.length);
  const targetUrl = new URL(targetPath + url.search, url.origin);

  // Writes must pass same-origin check first, then use 308 so method + body stay intact
  // and the browser switches cookie scope to Path=/atlas (never forwarding market_session).
  if (!['GET', 'HEAD'].includes(req.method)) {
    if (req.headers.get('origin') !== url.origin) return json({ error: '无效来源' }, 403);
    return new Response(null, {
      status: 308,
      headers: {
        Location: targetUrl.pathname + targetUrl.search,
        'Cache-Control': 'no-store',
        Deprecation: 'true',
      },
    });
  }

  // Public read requests can be served transparently via environment-bound Service Binding
  // with Cookie/Authorization stripped (zero cross-worker credential leakage).
  if (env?.ATLAS_SERVICE && typeof env.ATLAS_SERVICE.fetch === 'function') {
    const forwardHeaders = new Headers(req.headers);
    forwardHeaders.delete('cookie');
    forwardHeaders.delete('authorization');
    const upstream = await env.ATLAS_SERVICE.fetch(
      new Request(targetUrl.toString(), { method: req.method, headers: forwardHeaders }),
    );
    const headers = new Headers(upstream.headers);
    headers.set('Deprecation', 'true');
    headers.set('X-Poe2-Legacy-Route', targetPath);
    return new Response(upstream.body, { status: upstream.status, headers });
  }

  // Fallback when Service Binding is unavailable: safe same-origin 308 redirect.
  return new Response(null, {
    status: 308,
    headers: {
      Location: targetUrl.pathname + targetUrl.search,
      'Cache-Control': 'no-store',
      Deprecation: 'true',
    },
  });
}

async function routeMarket(req: Request, env: any): Promise<Response> {
  const url = new URL(req.url),
    p = url.pathname;
  if (p === '/') return Response.redirect(url.origin + '/market/' + url.search, 308);
  if (p !== '/market' && !p.startsWith('/market/')) return new Response('Not found', { status: 404 });
  try {
    const legacyAtlas = await handleLegacyAtlasApi(req, env, url);
    if (legacyAtlas) return legacyAtlas;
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
    if (p.startsWith('/market/api/')) return json({ error: '接口不存在' }, 404);
    return await marketAssets(req, env, url);
  } catch {
    return json({ error: '服务暂时不可用，请导出本地备份并稍后重试。' }, 503);
  }
}

export default {
  async fetch(req: Request, env: any): Promise<Response> {
    const isPreview = env?.APP_ENV === 'preview';
    const response = await routeMarket(req, env);
    if (!isPreview) return response;
    const previewResponse = new Response(response.body, response);
    previewResponse.headers.set('X-Robots-Tag', 'noindex, nofollow');
    previewResponse.headers.set('X-Poe2-Environment', 'preview');
    return previewResponse;
  },
};
