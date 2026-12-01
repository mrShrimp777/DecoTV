type SourceFetchOptions = Pick<RequestInit, 'headers' | 'cache' | 'signal'>;

export function isCfApiProxyEnabled(): boolean {
  return process.env.CF_API_PROXY_ENABLED === 'true';
}

export async function fetchSourceApi(
  upstream: string,
  options: SourceFetchOptions,
  direct: (() => Promise<Response>) | null = () => fetch(upstream, options),
): Promise<Response> {
  const useDirect = direct ?? (() => fetch(upstream, options));
  if (!isCfApiProxyEnabled()) return useDirect();

  const endpoint = new URL(process.env.CF_API_PROXY || '');
  const token = process.env.CF_API_PROXY_TOKEN;
  const timeout = Number(process.env.CF_API_PROXY_TIMEOUT || 3500);
  if (
    endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
    endpoint.hash || !token || !Number.isInteger(timeout) || timeout < 100 ||
    timeout > 30000
  ) {
    throw new Error('Invalid CF API proxy configuration');
  }

  endpoint.searchParams.set('url', upstream);
  const upstreamHeaders = new Headers(options.headers);
  const proxyHeaders = new Headers({ Authorization: `Bearer ${token}` });
  for (const name of ['Accept', 'Accept-Language', 'User-Agent']) {
    const value = upstreamHeaders.get(name);
    if (value) proxyHeaders.set(name, value);
  }

  const deadline = AbortSignal.timeout(timeout);
  const signal = options.signal
    ? AbortSignal.any([deadline, options.signal])
    : deadline;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetch(endpoint, {
        headers: proxyHeaders,
        cache: 'no-store',
        redirect: 'error',
        signal,
      });
    } catch {
      options.signal?.throwIfAborted();
      if (attempt === 0 && !deadline.aborted) continue;
      break;
    }

    const gatewayFailure =
      response.headers.get('x-decotv-proxy-result') === 'unavailable' ||
      [502, 503, 504, 520, 521, 522, 523, 524].includes(response.status) &&
      !response.headers.has('x-decotv-proxy-result');
    if (!gatewayFailure) return response;
    void response.body?.cancel().catch(() => undefined);
    if (deadline.aborted) break;
  }

  options.signal?.throwIfAborted();
  if (direct && process.env.CF_API_PROXY_FALLBACK === 'true') return direct();
  throw new Error('CF API proxy unavailable');
}