import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ClienteController } from '../src/cliente/controllers/cliente.controller.js';
import { ClienteRepository } from '../src/cliente/repositories/cliente.repository.js';
import { LoginController } from '../src/login/controllers/login.controller.js';
import { LoginRepository } from '../src/login/repositories/login.repository.js';
import { ProductoController } from '../src/producto/controllers/producto.controller.js';
import { ProductoRepository } from '../src/producto/repositories/producto.repository.js';
import { RetencionRepository } from '../src/producto/repositories/retencion.repository.js';
import { JwtAuthGuard } from '../src/login/guards/jwt-auth.guard.js';
import {
  createHttpApp,
  csrfHeaders,
  mockMethods,
  TEST_JWT_SECRET,
} from './test-utils/http-app.js';

const guards = { globalGuards: [JwtAuthGuard] };
const bearer = (payload: object, secret = TEST_JWT_SECRET, expiresIn: any = '1h') => ({
  authorization: `Bearer ${jwt.sign(payload, secret, { expiresIn })}`,
});

describe('Autenticación JWT global — rutas protegidas (SEC-01)', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () => mockMethods('listar', 'obtenerKpis', 'obtenerPorId', 'crear', 'actualizar');

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    repo = makeRepo();
    repo.listar.mockResolvedValue([]);
    app = await createHttpApp(ClienteController, [{ provide: ClienteRepository, useValue: repo }], guards);
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it.each([
    ['sin cabecera Authorization', {}],
    ['con un token firmado con otro secreto', bearer({ empresa_id: 4 }, 'secreto-ajeno')],
    ['con un token vencido', bearer({ empresa_id: 4 }, TEST_JWT_SECRET, -5)],
    ['con un token sin empresa', bearer({ sub: 7 })],
  ])('responde 401 %s y no llega al repositorio', async (_caso, headers) => {
    const response = await app.inject({ url: '/clientes?empresa_id=4', headers });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(repo.listar).not.toHaveBeenCalled();
  });

  it('acepta un token válido y responde 200', async () => {
    const response = await app.inject({ url: '/clientes', headers: bearer({ sub: 7, empresa_id: 4 }) });
    expect(response.statusCode).toBe(200);
    expect(repo.listar).toHaveBeenCalledExactlyOnceWith(4, { search: undefined });
  });
});

describe('Aislamiento multitenant — la empresa sale del token (SEC-02)', () => {
  let app: NestFastifyApplication;

  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('ignora ?empresa_id de otra empresa en lecturas', async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    const repo = mockMethods('listar', 'obtenerKpis', 'obtenerPorId', 'crear', 'actualizar');
    repo.obtenerPorId.mockResolvedValue({ id: 31 });
    app = await createHttpApp(ClienteController, [{ provide: ClienteRepository, useValue: repo }], guards);

    const response = await app.inject({ url: '/clientes/31?empresa_id=99', headers: bearer({ empresa_id: 4 }) });

    expect(response.statusCode).toBe(200);
    expect(repo.obtenerPorId).toHaveBeenCalledExactlyOnceWith(31, 4);
  });

  it('ignora empresa_id de otra empresa en el cuerpo y en el query al crear', async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    const repo = mockMethods('crearProducto');
    repo.crearProducto.mockResolvedValue({ id: 50 });
    app = await createHttpApp(
      ProductoController,
      [
        { provide: ProductoRepository, useValue: repo },
        { provide: RetencionRepository, useValue: mockMethods('actualizarEstado') },
      ],
      guards,
    );

    const response = await app.inject({
      method: 'POST',
      url: '/productos?empresa_id=99',
      headers: bearer({ empresa_id: 4 }),
      payload: { nombre: 'Tornillo', empresa_id: 99 },
    });

    expect(response.statusCode).toBe(201);
    expect(repo.crearProducto).toHaveBeenCalledExactlyOnceWith({ nombre: 'Tornillo', empresa_id: 4 }, 4);
  });

  it('una acción destructiva sin token no se ejecuta', async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    const repo = mockMethods('eliminarTodosLosProductos');
    app = await createHttpApp(
      ProductoController,
      [
        { provide: ProductoRepository, useValue: repo },
        { provide: RetencionRepository, useValue: mockMethods('actualizarEstado') },
      ],
      guards,
    );

    const response = await app.inject({ method: 'DELETE', url: '/productos/todos?empresa_id=4' });

    expect(response.statusCode).toBe(401);
    expect(repo.eliminarTodosLosProductos).not.toHaveBeenCalled();
  });
});

describe('Rutas públicas de login con el guard global activo', () => {
  let app: NestFastifyApplication;
  const repo = mockMethods('findByEmail', 'updatePassword', 'updateUltimoLogin');

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    vi.stubEnv('JWT_EXPIRES_IN', '1h');
    repo.findByEmail.mockResolvedValue({
      id: '7', empresa_id: '4', nombre: 'HTTP', apellido: 'Test', email: 'http@example.test',
      estado: 'activo', rol: 'administrador', password_hash: bcrypt.hashSync('test-password', 4),
      empresa: { nombre_comercial: 'Empresa HTTP' },
    });
    repo.updateUltimoLogin.mockResolvedValue(undefined);
    app = await createHttpApp(LoginController, [{ provide: LoginRepository, useValue: repo }], guards);
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('GET /login y GET /login/csrf-token no exigen token', async () => {
    expect((await app.inject({ url: '/login' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/login/csrf-token' })).statusCode).toBe(200);
  });

  it('POST /login emite un JWT que el guard acepta y que lleva la empresa del usuario', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/login',
      headers: await csrfHeaders(app),
      payload: { email: 'http@example.test', password: 'test-password' },
    });
    expect(response.statusCode).toBe(200);
    const payload = jwt.verify(response.json().token, TEST_JWT_SECRET) as jwt.JwtPayload;
    expect(payload).toMatchObject({ sub: 7, empresa_id: 4, rol: 'administrador' });
  });
});
