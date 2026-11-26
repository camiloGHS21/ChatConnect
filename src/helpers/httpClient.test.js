import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { createSsrLoader } from '../test-utils/viteSsr.js';

let ssr;
let apiClient;
let getCsrfToken;
let defaultMock;
let clientMock;

before(async () => {
  ssr = await createSsrLoader();
  ({ apiClient, getCsrfToken } = await ssr.load('/src/helpers/httpClient.js'));
});

after(async () => {
  await ssr.close();
});

beforeEach(() => {
  defaultMock?.restore();
  clientMock?.restore();
  defaultMock = new MockAdapter(axios);
  clientMock = new MockAdapter(apiClient);
});

// Este test va primero: al inicio del proceso la caché de token CSRF está vacía,
// por lo que el interceptor debe solicitarlo antes de firmar la petición mutable.
test('inyecta el header x-csrf-token en peticiones mutables (POST)', async () => {
  defaultMock.onGet(/\/login\/csrf-token/).reply(200, { csrfToken: 'tok-post' });
  let seenHeaders;
  clientMock.onPost('/secure').reply((config) => {
    seenHeaders = config.headers;
    return [200, { ok: true }];
  });

  await apiClient.post('/secure', { a: 1 });
  assert.equal(seenHeaders['x-csrf-token'], 'tok-post');
});

test('no inyecta x-csrf-token en peticiones de solo lectura (GET)', async () => {
  let seenHeaders;
  clientMock.onGet('/public').reply((config) => {
    seenHeaders = config.headers;
    return [200, { ok: true }];
  });

  await apiClient.get('/public');
  assert.equal(seenHeaders['x-csrf-token'], undefined);
});

test('getCsrfToken devuelve el token del backend', async () => {
  defaultMock.onGet(/\/login\/csrf-token/).reply(200, { csrfToken: 'tok-123' });
  assert.equal(await getCsrfToken(), 'tok-123');
});

test('getCsrfToken devuelve null y no lanza si el backend falla', async () => {
  defaultMock.onGet(/\/login\/csrf-token/).reply(500);
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await getCsrfToken(), null);
  } finally {
    console.warn = originalWarn;
  }
});

test('renueva el token y reintenta una vez ante 403 con FST_CSRF_INVALID_TOKEN', async () => {
  defaultMock.onGet(/\/login\/csrf-token/).reply(200, { csrfToken: 'tok-renewed' });
  let attempts = 0;
  clientMock.onPost('/retry').reply((config) => {
    attempts += 1;
    if (config.headers['x-csrf-token'] === 'tok-renewed') {
      return [200, { ok: true }];
    }
    return [403, { code: 'FST_CSRF_INVALID_TOKEN' }];
  });

  const res = await apiClient.post('/retry', {});
  assert.equal(res.status, 200);
  assert.equal(attempts, 2);
});

test('propaga el error cuando el 403 no es por token CSRF', async () => {
  clientMock.onGet('/forbidden').reply(403, { code: 'OTRO_MOTIVO' });
  await assert.rejects(() => apiClient.get('/forbidden'));
});
