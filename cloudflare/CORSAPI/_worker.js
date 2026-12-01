const apiPath = '/cms';
const maxRedirects = 3;

function targetUrl(value) {
  const url = new URL(value);
  if (
    !['https:', 'http:'].includes(url.protocol) || url.username ||
    url.password || url.port || url.hash ||
    !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) ||
    /\.(?:localhost|local|internal|test|invalid|onion)$/i.test(url.hostname)
  ) {
    throw new Error('Invalid proxy target');
  }
  return url;
}

function normalizePath(path) {
  return path.replace(/\/$/, '');
}

function isAllowed(url, entries) {
  return entries.some((entry) => {
    if (url.origin !== entry.origin) return false;
    const path = normalizePath(url.pathname);
    if (entry.pathname.endsWith('/index.php/vod/detail/id/')) {
      return path.startsWith(entry.pathname) &&
        /^[a-z0-9_-]+\.html$/i.test(path.slice(entry.pathname.length));
    }
    return path === normalizePath(entry.pathname);
  });
}

function failure(status, result) {
  return new Response(null, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-DecoTV-Proxy-Result': result },
  });
}

export default {
  async fetch(request, env) {
    const incoming = new URL(request.url);
    if (incoming.pathname !== apiPath) return failure(404, 'policy');
    if (request.method !== 'GET') return failure(405, 'policy');
    if (!env.CF_API_PROXY_TOKEN) return failure(503, 'policy');
    if (request.headers.get('Authorization') !== `Bearer ${env.CF_API_PROXY_TOKEN}`) {
      return failure(401, 'policy');
    }

    let allowed;
    let target;
    try {
      allowed = JSON.parse(env.CF_API_PROXY_ALLOWED_URLS || '[]').map(targetUrl);
      target = targetUrl(incoming.searchParams.get('url'));
    } catch {
      return failure(400, 'policy');
    }

    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
      if (!isAllowed(target, allowed)) return failure(403, 'policy');
      const headers = new Headers();
      for (const name of ['Accept', 'Accept-Language', 'User-Agent']) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
      }
      headers.set('Referer', `${target.origin}/`);
      headers.set('Origin', target.origin);

      let response;
      try {
        response = await fetch(target, { headers, redirect: 'manual' });
      } catch {
        return failure(502, 'unavailable');
      }

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        void response.body?.cancel().catch(() => undefined);
        try {
          const location = response.headers.get('Location');
          if (!location || redirects === maxRedirects) return failure(502, 'policy');
          target = targetUrl(new URL(location, target).href);
        } catch {
          return failure(502, 'policy');
        }
        continue;
      }

      if (response.status === 429 || response.status >= 500) {
        void response.body?.cancel().catch(() => undefined);
        return failure(502, 'unavailable');
      }

      return new Response(response.body, {
        status: response.status,
        headers: {
          'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-DecoTV-Proxy-Result': 'upstream',
        },
      });
    }
    return failure(502, 'policy');
  },
};