import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const load = async (source) => import(
  'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
);
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { fetchSourceApi } = await load(ts.transpileModule(
  read('../src/lib/cf-api-proxy.ts'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText);
const { default: worker } = await load(read('../cloudflare/CORSAPI/_worker.js'));
const upstream = 'https://source.example/api.php?wd=%E7%94%B5%E5%BD%B1%26%2B%25&pg=2';
const endpoint = 'https://relay.example/cms';
const originalFetch = globalThis.fetch;
const settings = {
  CF_API_PROXY_ENABLED: 'true',
  CF_API_PROXY: endpoint,
  CF_API_PROXY_TOKEN: 'fixture',
  CF_API_PROXY_TIMEOUT: '500',
  CF_API_PROXY_FALLBACK: 'true',
};
const originalValues = Object.fromEntries(
  Object.keys(settings).map((key) => [key, process.env[key]]),
);

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(originalValues)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('disabled relay uses the existing upstream request', async () => {
  process.env.CF_API_PROXY_ENABLED = 'false';
  globalThis.fetch = async (target) => {
    assert.equal(target, upstream);
    return new Response('direct');
  };
  assert.equal(await (await fetchSourceApi(upstream, {})).text(), 'direct');
});

test('relay preserves nested query and contains credentials at relay boundary', async () => {
  Object.assign(process.env, settings);
  globalThis.fetch = async (target, options) => {
    assert.equal(target.searchParams.get('url'), upstream);
    assert.equal(target.pathname, '/cms');
    assert.equal(options.headers.get('Authorization'), 'Bearer fixture');
    assert.equal(options.headers.has('Cookie'), false);
    assert.equal(options.redirect, 'error');
    return new Response('relayed');
  };
  const result = await fetchSourceApi(upstream, { headers: { Cookie: 'browser-cookie' } });
  assert.equal(await result.text(), 'relayed');
});

test('gateway failure retries once, then falls back without relay credentials', async () => {
  Object.assign(process.env, settings);
  let calls = 0;
  globalThis.fetch = async (target, options) => {
    calls++;
    if (target !== upstream) return new Response(null, { status: 502 });
    assert.equal(new Headers(options.headers).has('Authorization'), false);
    return new Response('direct');
  };
  assert.equal(await (await fetchSourceApi(upstream, {})).text(), 'direct');
  assert.equal(calls, 3);
});

test('explicit policy response is returned without direct fallback', async () => {
  Object.assign(process.env, settings);
  globalThis.fetch = async () => new Response(null, {
    status: 502,
    headers: { 'X-DecoTV-Proxy-Result': 'policy' },
  });
  const result = await fetchSourceApi(upstream, {}, async () => {
    assert.fail('unexpected direct fallback');
  });
  assert.equal(result.status, 502);
});

test('proxy timeout allows fallback when the original request is still active', async () => {
  Object.assign(process.env, settings, { CF_API_PROXY_TIMEOUT: '100' });
  globalThis.fetch = async (_target, { signal }) => new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, 1000);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });
  const response = await fetchSourceApi(upstream, {}, async () => new Response('fallback'));
  assert.equal(await response.text(), 'fallback');
});

const workerEnv = {
  CF_API_PROXY_TOKEN: 'fixture',
  CF_API_PROXY_ALLOWED_URLS: '["https://source.example/api.php","https://source.example/index.php/vod/detail/id/"]',
};
function workerRequest(target, token = 'fixture') {
  const url = new URL(endpoint);
  url.searchParams.set('url', target);
  return new Request(url, { headers: { Authorization: 'Bearer ' + token, Cookie: 'ignored' } });
}

test('worker denies unauthenticated and unconfigured paths', async () => {
  globalThis.fetch = async () => assert.fail('unexpected outbound request');
  assert.equal((await worker.fetch(workerRequest(upstream, 'wrong'), workerEnv)).status, 401);
  assert.equal((await worker.fetch(workerRequest('https://source.example/other'), workerEnv)).status, 403);
});

test('worker validates redirects and forwards only permitted headers', async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url.href, upstream);
    assert.equal(options.headers.has('Authorization'), false);
    assert.equal(options.headers.has('Cookie'), false);
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: 302, headers: { Location: 'https://other.example/api.php' } });
  };
  const response = await worker.fetch(workerRequest(upstream), workerEnv);
  assert.equal(response.status, 403);
});

test('worker supports allowlisted special HTML details', async () => {
  globalThis.fetch = async () => new Response('<h1>Movie</h1>', {
    headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'private=1' },
  });
  const response = await worker.fetch(workerRequest('https://source.example/index.php/vod/detail/id/42.html'), workerEnv);
  assert.equal(response.status, 200);
  assert.equal(response.headers.has('Set-Cookie'), false);
  assert.equal(await response.text(), '<h1>Movie</h1>');
});