import { json } from '../http.ts';

export async function marketAssets(req: Request, env: any, url: URL): Promise<Response> {
  const p = url.pathname;
  if (!['GET', 'HEAD'].includes(req.method)) return json({ error: 'Method not allowed' }, 405);
  if (p === '/' || p === '/market') return Response.redirect(url.origin + '/market/' + url.search, 308);
  if (p === '/market/atlas' || p.startsWith('/market/atlas/')) {
    const suffix = p.slice('/market/atlas'.length) || '/';
    const target = ['/editor', '/editor/', '/index.html'].includes(suffix)
      ? '/atlas/editor/'
      : '/atlas' + suffix;
    return Response.redirect(url.origin + target + url.search, 308);
  }
  url.pathname = ['/market/', '/market/editor', '/market/editor/'].includes(p)
    ? '/index.html'
    : p.slice('/market'.length);
  const result = await env.ASSETS.fetch(new Request(url, req));
  const headers = new Headers(result.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'same-origin');
  return new Response(result.body, { status: result.status, headers });
}
