import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { LoginController } from '../src/login/controllers/login.controller.js';
import { LoginRepository } from '../src/login/repositories/login.repository.js';
import {
  createHttpApp,
  csrfHeaders,
  mockMethods,
  TEST_JWT_SECRET,
  TEST_ORIGIN,
} from './test-utils/http-app.js';

describe('Login HTTP — real CSRF, signed cookies, bcrypt, JWT and throttler', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () =>
    mockMethods('findByEmail', 'updatePassword', 'updateUltimoLogin');
  const credentials = { email: 'http@example.test', password: 'test-password' };
  const user = () => ({
    id: '7',
    empresa_id: '4',
    nombre: 'HTTP',
    apellido: 'Test',
    email: credentials.email,
    estado: 'activo',
    rol: 'administrador',
    password_hash: bcrypt.hashSync(credentials.password, 4),
    empresa: { nombre_comercial: 'Empresa HTTP', razon_social: 'HTTP SAS' },
  });

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    vi.stubEnv('JWT_EXPIRES_IN', '1h');
    repo = makeRepo();
    repo.findByEmail.mockResolvedValue(user());
    repo.updatePassword.mockResolvedValue(undefined);
    repo.updateUltimoLogin.mockResolvedValue(undefined);
    app = await createHttpApp(LoginController, [
      { provide: LoginRepository, useValue: repo },
    ]);
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('serves public health with security and credentialed CORS headers', async () => {
    const response = await app.inject({
      url: '/login',
      headers: { origin: TEST_ORIGIN },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'ok',
      service: 'chatconnect-auth',
      timestamp: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(response.json().timestamp))).toBe(false);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cross-origin-resource-policy']).toBe(
      'cross-origin',
    );
    expect(response.headers['access-control-allow-origin']).toBe(TEST_ORIGIN);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(repo.findByEmail).not.toHaveBeenCalled();
  });

  it('answers CSRF preflight and does not authorize an unknown origin', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/login',
      headers: {
        origin: TEST_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-csrf-token',
      },
    });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-headers']).toContain(
      'x-csrf-token',
    );
    const blocked = await app.inject({
      url: '/login',
      headers: { origin: 'https://unknown.test' },
    });
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('issues an opaque token backed by a signed, same-site cookie', async () => {
    const response = await app.inject({ url: '/login/csrf-token' });
    expect(response.statusCode).toBe(200);
    expect(response.json().csrfToken).toEqual(expect.any(String));
    expect(response.json().csrfToken.length).toBeGreaterThan(20);
    expect(response.headers['set-cookie']).toContain('_csrf=');
    expect(response.headers['set-cookie']).toContain('SameSite=Lax');
    expect(response.headers['set-cookie']).toContain('Path=/');
  });

  it.each([
    'missing-both',
    'missing-token',
    'missing-cookie',
    'wrong-token',
    'tampered-cookie',
    'other-session',
  ])('rejects %s before looking up credentials', async (scenario) => {
    const valid = await csrfHeaders(app);
    let headers: Record<string, string> = { ...valid };
    if (scenario === 'missing-both') headers = {};
    if (scenario === 'missing-token') delete headers['x-csrf-token'];
    if (scenario === 'missing-cookie') delete headers.cookie;
    if (scenario === 'wrong-token')
      headers['x-csrf-token'] = 'not-a-valid-token';
    if (scenario === 'tampered-cookie') headers.cookie += 'tampered';
    if (scenario === 'other-session')
      headers.cookie = (await csrfHeaders(app)).cookie;
    const response = await app.inject({
      method: 'POST',
      url: '/login',
      headers,
      payload: credentials,
    });
    expect(response.statusCode).toBe(403);
    // The real plugin sends its rejection directly, rather than invoking
    // the guard callback with an error (unlike a simple callback double).
    const missingSecret = [
      'missing-both',
      'missing-cookie',
      'tampered-cookie',
    ].includes(scenario);
    expect(response.json()).toEqual({
      statusCode: 403,
      message: missingSecret ? 'Missing csrf secret' : 'Invalid csrf token',
    });
    expect(repo.findByEmail).not.toHaveBeenCalled();
  });

  it('logs in using real bcrypt and returns a verifiable, sanitized JWT response', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/login',
      headers: await csrfHeaders(app),
      payload: credentials,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(jwt.verify(body.token, TEST_JWT_SECRET)).toMatchObject({
      sub: 7,
      empresa_id: 4,
      email: credentials.email,
      rol: 'administrador',
      exp: expect.any(Number),
      iat: expect.any(Number),
    });
    expect(body.user).toEqual({
      id: 7,
      empresa_id: 4,
      nombre: 'HTTP',
      apellido: 'Test',
      email: credentials.email,
      rol: 'administrador',
    });
    expect(body.empresa).toMatchObject({ id: 4, nombre: 'Empresa HTTP' });
    expect(response.body).not.toContain('password');
    expect(repo.findByEmail).toHaveBeenCalledExactlyOnceWith(credentials.email);
    expect(repo.updateUltimoLogin).toHaveBeenCalledExactlyOnceWith('7');
    expect(repo.updatePassword).not.toHaveBeenCalled();
  });

  it('migrates a legacy password via the repository double before issuing a token', async () => {
    repo.findByEmail.mockResolvedValue({
      ...user(),
      password_hash: credentials.password,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/login',
      headers: await csrfHeaders(app),
      payload: credentials,
    });
    expect(response.statusCode).toBe(200);
    const [id, hash] = repo.updatePassword.mock.calls[0];
    expect(id).toBe('7');
    expect(hash).not.toBe(credentials.password);
    expect(await bcrypt.compare(credentials.password, hash)).toBe(true);
  });

  it.each([
    {},
    { email: credentials.email },
    { password: credentials.password },
  ])(
    'returns 400 for incomplete credentials %j with valid CSRF',
    async (payload) => {
      const response = await app.inject({
        method: 'POST',
        url: '/login',
        headers: await csrfHeaders(app),
        payload,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: 'Debes proporcionar correo y contraseña',
      });
      expect(repo.findByEmail).not.toHaveBeenCalled();
    },
  );

  it.each(['unknown', 'inactive', 'wrong-password'])(
    'returns 401 for %s without emitting tokens or updating last login',
    async (scenario) => {
      if (scenario === 'unknown') repo.findByEmail.mockResolvedValue(null);
      if (scenario === 'inactive')
        repo.findByEmail.mockResolvedValue({ ...user(), estado: 'inactivo' });
      const response = await app.inject({
        method: 'POST',
        url: '/login',
        headers: await csrfHeaders(app),
        payload: {
          ...credentials,
          password:
            scenario === 'wrong-password' ? 'wrong' : credentials.password,
        },
      });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toHaveProperty('error');
      expect(response.json()).not.toHaveProperty('token');
      expect(repo.updateUltimoLogin).not.toHaveBeenCalled();
      expect(repo.updatePassword).not.toHaveBeenCalled();
    },
  );

  it('sanitizes an unexpected lookup failure as HTTP 500', async () => {
    repo.findByEmail.mockRejectedValue(new Error('private database details'));
    const response = await app.inject({
      method: 'POST',
      url: '/login',
      headers: await csrfHeaders(app),
      payload: credentials,
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
    expect(repo.updateUltimoLogin).not.toHaveBeenCalled();
  });

  it('still issues a valid token when the background last-login write rejects', async () => {
    repo.updateUltimoLogin.mockRejectedValue(
      new Error('last login write failed'),
    );
    const response = await app.inject({
      method: 'POST',
      url: '/login',
      headers: await csrfHeaders(app),
      payload: credentials,
    });
    expect(response.statusCode).toBe(200);
    expect(jwt.verify(response.json().token, TEST_JWT_SECRET)).toMatchObject({
      sub: 7,
    });
    expect(repo.updateUltimoLogin).toHaveBeenCalledExactlyOnceWith('7');
  });

  it('enforces the real five-attempt route limit, without a sixth repository call', async () => {
    repo.findByEmail.mockResolvedValue(null);
    const headers = await csrfHeaders(app);
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await app.inject({
        method: 'POST',
        url: '/login',
        headers,
        payload: credentials,
      });
      expect(response.statusCode).toBe(401);
    }
    const response = await app.inject({
      method: 'POST',
      url: '/login',
      headers,
      payload: credentials,
    });
    expect(response.statusCode).toBe(429);
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    expect(repo.findByEmail).toHaveBeenCalledTimes(5);
  });
});
