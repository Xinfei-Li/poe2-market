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

const HOME_ADMIN_NEXT_PATHS = new Set(['/admin', '/admin/', '/market/navigation-admin', '/market/navigation-admin/']);
const isLegacyAtlasNextPath = (v: string | null) =>
  v === '/atlas' || v === '/atlas/' || v === '/atlas/editor' || v === '/atlas/editor/' || v === '/market/atlas' || v === '/market/atlas/';

/** Filter cookies to an explicit allowlist so market_session never leaks across workers. */
function filterCookieHeader(cookieHeader: string | null, allowedNames: string[]): string | null {
  if (!cookieHeader || !allowedNames.length) return null;
  const allow = new Set(allowedNames);
  const kept = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .filter((part) => {
      const eq = part.indexOf('=');
      return eq > 0 && allow.has(part.slice(0, eq).trim());
    });
  return kept.length ? kept.join('; ') : null;
}

async function forwardViaService(
  service: { fetch(request: Request): Promise<Response> },
  req: Request,
  targetUrl: URL,
  allowedCookies: string[],
  rawBody?: string,
): Promise<Response> {
  const headers = new Headers(req.headers);
  headers.delete('authorization');
  const filteredCookie = filterCookieHeader(req.headers.get('cookie'), allowedCookies);
  if (filteredCookie) headers.set('cookie', filteredCookie);
  else headers.delete('cookie');

  const init: RequestInit = { method: req.method, headers, redirect: 'manual' };
  if (!['GET', 'HEAD'].includes(req.method)) {
    init.body = rawBody !== undefined ? rawBody : await req.arrayBuffer();
  }
  const upstream = await service.fetch(new Request(targetUrl.toString(), init));
  const resHeaders = new Headers(upstream.headers);
  resHeaders.set('Deprecation', 'true');
  resHeaders.set('X-Poe2-Legacy-Route', targetUrl.pathname);
  return new Response(upstream.body, { status: upstream.status, headers: resHeaders });
}

async function handleLegacyAtlasApi(req: Request, env: any, url: URL): Promise<Response | null> {
  const p = url.pathname;
  if (!LEGACY_ATLAS_API_PATHS.has(p)) return null;
  if (!['GET', 'HEAD'].includes(req.method) && req.headers.get('origin') !== url.origin) {
    return json({ error: '无效来源' }, 403);
  }
  const targetPath = '/atlas/api/' + p.slice('/market/api/'.length);
  const targetUrl = new URL(targetPath + url.search, url.origin);

  // Forward transparently via ATLAS_SERVICE (method + body intact, only atlas_session forwarded).
  if (env?.ATLAS_SERVICE && typeof env.ATLAS_SERVICE.fetch === 'function') {
    return await forwardViaService(env.ATLAS_SERVICE, req, targetUrl, ['atlas_session']);
  }
  // Safe fallback when Service Binding is absent (e.g. standalone local dev).
  return new Response(null, {
    status: 308,
    headers: {
      Location: targetUrl.pathname + targetUrl.search,
      'Cache-Control': 'no-store',
      Deprecation: 'true',
    },
  });
}

function isLegacyHomeApiPath(pathname: string): boolean {
  return (
    pathname === '/market/api/guestbook' ||
    pathname.startsWith('/market/api/guestbook/') ||
    pathname === '/market/api/navigation' ||
    pathname.startsWith('/market/api/navigation/')
  );
}

async function handleLegacyHomeCompat(req: Request, env: any, url: URL): Promise<Response | null> {
  const p = url.pathname;

  // 1. Legacy home admin path canonicalization
  if (p === '/market/navigation-admin' || p === '/market/navigation-admin/') {
    if (!['GET', 'HEAD'].includes(req.method)) {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/admin',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  // 2. Legacy home APIs (/market/api/navigation*, /market/api/guestbook*)
  if (isLegacyHomeApiPath(p)) {
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.get('origin') !== url.origin) {
      return json({ error: '无效来源' }, 403);
    }
    const targetPath = '/api/' + p.slice('/market/api/'.length);
    const targetUrl = new URL(targetPath + url.search, url.origin);
    if (env?.HOME_SERVICE && typeof env.HOME_SERVICE.fetch === 'function') {
      // Only forward poe2_admin_session (never market_session).
      return await forwardViaService(env.HOME_SERVICE, req, targetUrl, ['poe2_admin_session']);
    }
    return json({ error: '主站服务桥接未配置，请刷新页面后重试。' }, 503);
  }

  // 3. Legacy home admin & atlas login / logout bridging (without breaking /market/login for market!)
  if (p === '/market/login') {
    const queryNext = url.searchParams.get('next') ?? '';
    if (req.method === 'GET' && HOME_ADMIN_NEXT_PATHS.has(queryNext)) {
      const targetUrl = new URL('/login?next=/admin', url.origin);
      if (env?.HOME_SERVICE && typeof env.HOME_SERVICE.fetch === 'function') {
        return await forwardViaService(env.HOME_SERVICE, req, targetUrl, ['poe2_admin_session']);
      }
      return new Response(null, {
        status: 303,
        headers: { Location: '/login?next=/admin', 'Cache-Control': 'no-store' },
      });
    }
    if (req.method === 'GET' && isLegacyAtlasNextPath(queryNext)) {
      const targetUrl = new URL('/atlas/login?next=/atlas/', url.origin);
      if (env?.ATLAS_SERVICE && typeof env.ATLAS_SERVICE.fetch === 'function') {
        return await forwardViaService(env.ATLAS_SERVICE, req, targetUrl, ['atlas_session']);
      }
      return new Response(null, {
        status: 303,
        headers: { Location: '/atlas/login?next=/atlas/', 'Cache-Control': 'no-store' },
      });
    }
    if (req.method === 'POST') {
      const cloned = req.clone();
      const raw = await cloned.text();
      if (raw.length <= 2000) {
        const formNext = new URLSearchParams(raw).get('next') ?? '';
        if (HOME_ADMIN_NEXT_PATHS.has(formNext)) {
          if (req.headers.get('origin') !== url.origin) return json({ error: '无效来源' }, 403);
          const targetUrl = new URL('/login', url.origin);
          if (env?.HOME_SERVICE && typeof env.HOME_SERVICE.fetch === 'function') {
            return await forwardViaService(env.HOME_SERVICE, req, targetUrl, ['poe2_admin_session'], raw);
          }
          return json({ error: '主站登录桥接未配置，请访问 /login 登录后台。' }, 503);
        }
        if (isLegacyAtlasNextPath(formNext)) {
          if (req.headers.get('origin') !== url.origin) return json({ error: '无效来源' }, 403);
          const targetUrl = new URL('/atlas/login', url.origin);
          if (env?.ATLAS_SERVICE && typeof env.ATLAS_SERVICE.fetch === 'function') {
            return await forwardViaService(env.ATLAS_SERVICE, req, targetUrl, ['atlas_session'], raw);
          }
          return json({ error: '异界天赋登录桥接未配置，请访问 /atlas/login 登录。' }, 503);
        }
      }
    }
  }

  if (p === '/market/logout' && req.method === 'POST') {
    const queryNext = url.searchParams.get('next') ?? '';
    if (HOME_ADMIN_NEXT_PATHS.has(queryNext)) {
      if (req.headers.get('origin') !== url.origin) return json({ error: '无效来源' }, 403);
      const targetUrl = new URL('/logout?next=/admin', url.origin);
      if (env?.HOME_SERVICE && typeof env.HOME_SERVICE.fetch === 'function') {
        return await forwardViaService(env.HOME_SERVICE, req, targetUrl, ['poe2_admin_session']);
      }
      return json({ error: '主站退出桥接未配置，请刷新页面后重试。' }, 503);
    }
    if (isLegacyAtlasNextPath(queryNext)) {
      if (req.headers.get('origin') !== url.origin) return json({ error: '无效来源' }, 403);
      const targetUrl = new URL('/atlas/logout?next=/atlas/', url.origin);
      if (env?.ATLAS_SERVICE && typeof env.ATLAS_SERVICE.fetch === 'function') {
        return await forwardViaService(env.ATLAS_SERVICE, req, targetUrl, ['atlas_session']);
      }
      return json({ error: '异界天赋退出桥接未配置，请刷新页面后重试。' }, 503);
    }
  }

  return null;
}

async function routeMarket(req: Request, env: any): Promise<Response> {
  const url = new URL(req.url),
    p = url.pathname;
  if (p === '/') return Response.redirect(url.origin + '/market/' + url.search, 308);
  if (p !== '/market' && !p.startsWith('/market/')) return new Response('Not found', { status: 404 });
  try {
    const legacyAtlas = await handleLegacyAtlasApi(req, env, url);
    if (legacyAtlas) return legacyAtlas;
    const legacyHome = await handleLegacyHomeCompat(req, env, url);
    if (legacyHome) return legacyHome;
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
    if (
      env?.MIGRATION_READ_ONLY === '1' &&
      !['GET', 'HEAD'].includes(req.method) &&
      (p === '/market/api/archives' || p.startsWith('/market/api/archives/') || p === '/market/api/directory-groups')
    ) {
      return new Response(
        JSON.stringify({ error: '正在进行数据迁移切换，当前为只读模式，请稍后重试。', code: 'MIGRATION_READ_ONLY' }),
        {
          status: 503,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Poe2-Tools-Write-Frozen': '1',
          },
        },
      );
    }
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
