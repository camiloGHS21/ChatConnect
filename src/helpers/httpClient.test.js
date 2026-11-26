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

/** Simula un navegador mínimo para verificar el cierre de sesión ante un 401. */
function navegadorFalso(pathname = '/pedidos', search = '?estado=pendiente') {
  const almacen = new Map([['_REBACK_AUTH_KEY_', JSON.stringify({ token: 'vencido', user: { empresa_id: 4 } })]]);
  const destinos = [];
  globalThis.window = {
    localStorage: {
      getItem: (k) => almacen.get(k) ?? null,
      setItem: (k, v) => almacen.set(k, v),
      removeItem: (k) => almacen.delete(k),
    },
    location: { pathname, search, assign: (url) => destinos.push(url) },
  };
  return { almacen, destinos };
}

test('ante un 401 de la API borra la sesión y envía al login conservando la ruta', async (t) => {
  const { almacen, destinos } = navegadorFalso();
  t.after(() => { delete globalThis.window; });
  clientMock.onGet('/pedido').reply(401, { code: 'AUTH_REQUIRED' });

  await assert.rejects(() => apiClient.get('/pedido'), (error) => error.response.status === 401);

  assert.equal(almacen.has('_REBACK_AUTH_KEY_'), false);
  assert.deepEqual(destinos, ['/auth/sign-in?redirectTo=%2Fpedidos%3Festado%3Dpendiente']);
});

test('un 401 del propio login (credenciales erradas) no cierra sesión ni redirige', async (t) => {
  const { almacen, destinos } = navegadorFalso('/auth/sign-in', '');
  t.after(() => { delete globalThis.window; });
  clientMock.onPost('/login').reply(401, { error: 'Correo electrónico o contraseña incorrectos' });
  defaultMock.onGet(/\/login\/csrf-token/).reply(200, { csrfToken: 'tok-login' });

  await assert.rejects(() => apiClient.post('/login', { email: 'a@example.test', password: 'x' }));

  assert.equal(almacen.has('_REBACK_AUTH_KEY_'), true);
  assert.deepEqual(destinos, []);
});

test('si ya está en la pantalla de login, un 401 borra la sesión sin redirigir de nuevo', async (t) => {
  const { almacen, destinos } = navegadorFalso('/auth/sign-in', '');
  t.after(() => { delete globalThis.window; });
  clientMock.onGet('/dashboard').reply(401, { code: 'AUTH_REQUIRED' });

  await assert.rejects(() => apiClient.get('/dashboard'));

  assert.equal(almacen.has('_REBACK_AUTH_KEY_'), false);
  assert.deepEqual(destinos, []);
});
