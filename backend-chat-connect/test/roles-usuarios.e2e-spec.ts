import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import jwt from 'jsonwebtoken';
import { InventarioController } from '../src/inventario/controllers/inventario.controller.js';
import { InventarioRepository } from '../src/inventario/repositories/inventario.repository.js';
import { JwtAuthGuard } from '../src/login/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/login/guards/roles.guard.js';
import { UsuarioController } from '../src/usuario/controllers/usuario.controller.js';
import { UsuarioRepository } from '../src/usuario/repositories/usuario.repository.js';
import { createHttpApp, mockMethods, TEST_JWT_SECRET } from './test-utils/http-app.js';

// typeorm no carga sus decoradores bajo Vitest en este entorno (falla igual empresa.controller.spec).
vi.mock('../src/usuario/repositories/usuario.repository.js', () => ({ UsuarioRepository: class {} }));
Reflect.defineMetadata('design:paramtypes', [Object, Object, Reflector], ThrottlerGuard);

const guards = { globalGuards: [JwtAuthGuard, RolesGuard] };
const como = (rol: string, empresa = 4, sub = 11) => ({
  authorization: `Bearer ${jwt.sign({ sub, empresa_id: empresa, rol }, TEST_JWT_SECRET, { expiresIn: '1h' })}`,
});

describe('Usuarios y roles — HTTP (RNF-05)', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof mockMethods<'listar' | 'crear' | 'actualizar'>>;

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    repo = mockMethods('listar', 'crear', 'actualizar');
    app = await createHttpApp(UsuarioController, [{ provide: UsuarioRepository, useValue: repo }], guards);
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('el asesor no puede ver, crear ni editar usuarios (403 ROLE_FORBIDDEN, no 401)', async () => {
    const headers = como('asesor');
    for (const [method, url] of [['GET', '/usuarios'], ['POST', '/usuarios'], ['PATCH', '/usuarios/5']] as const) {
      const r = await app.inject({ method, url, headers, payload: {} });
      expect(r.statusCode, `${method} ${url}`).toBe(403);
      expect(r.json()).toMatchObject({ code: 'ROLE_FORBIDDEN' });
    }
    expect(Object.values(repo).every((fn) => !fn.mock.calls.length)).toBe(true);
  });

  it('sin sesión responde 401 antes de evaluar el rol', async () => {
    expect((await app.inject({ url: '/usuarios' })).statusCode).toBe(401);
  });

  it('el administrador lista, crea y edita solo en la empresa de su token', async () => {
    const headers = como('Administrador', 4, 11);
    repo.listar.mockResolvedValue([{ id: 1 }]);
    repo.crear.mockResolvedValue({ id: 9, rol: 'asesor' });
    repo.actualizar.mockResolvedValue({ id: 5, estado: 'inactivo' });

    expect((await app.inject({ url: '/usuarios?empresa_id=99', headers })).json()).toEqual([{ id: 1 }]);
    expect(repo.listar).toHaveBeenCalledExactlyOnceWith(4);

    const nuevo = { nombre: 'Luis', email: 'l@x.co', password: 'clave-segura-1', rol: 'asesor' };
    const creado = await app.inject({ method: 'POST', url: '/usuarios', headers, payload: nuevo });
    expect(creado.statusCode).toBe(201);
    expect(repo.crear).toHaveBeenCalledExactlyOnceWith(4, nuevo);

    await app.inject({ method: 'PATCH', url: '/usuarios/5?empresa_id=99', headers, payload: { estado: 'inactivo' } });
    expect(repo.actualizar).toHaveBeenCalledExactlyOnceWith(4, 5, { estado: 'inactivo' }, 11);
  });

  it('propaga las validaciones del repositorio como 400', async () => {
    repo.crear.mockRejectedValueOnce(new BadRequestException('La contraseña debe tener al menos 8 caracteres'));
    const r = await app.inject({ method: 'POST', url: '/usuarios', headers: como('administrador'), payload: {} });
    expect(r.statusCode).toBe(400);
  });
});

describe('Roles sobre rutas reales — inventario (solo administrador)', () => {
  let app: NestFastifyApplication;
  const inventarioRepo = () => {
    const metodos = Object.getOwnPropertyNames(InventarioRepository.prototype).filter((m) => m !== 'constructor');
    return Object.fromEntries(metodos.map((m) => [m, vi.fn().mockResolvedValue({ ok: true })]));
  };
  let doble: ReturnType<typeof inventarioRepo>;

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    doble = inventarioRepo();
    app = await createHttpApp(InventarioController, [{ provide: InventarioRepository, useValue: doble }], guards);
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('el asesor no puede consultar ni ajustar el inventario (403)', async () => {
    const headers = como('asesor');
    for (const [method, url] of [['GET', '/inventario'], ['GET', '/inventario/kpis'], ['POST', '/inventario/3/ajuste']] as const) {
      const r = await app.inject({ method, url, headers, payload: { existencia: 5 } });
      expect(r.statusCode, `${method} ${url}`).toBe(403);
      expect(r.json()).toMatchObject({ code: 'ROLE_FORBIDDEN' });
    }
    expect(Object.values(doble).every((fn) => !fn.mock.calls.length)).toBe(true);
  });

  it('el administrador consulta y ajusta el inventario', async () => {
    const headers = como('administrador');
    expect((await app.inject({ url: '/inventario', headers })).statusCode).toBe(200);
    const ajuste = await app.inject({ method: 'POST', url: '/inventario/3/ajuste', headers, payload: { existencia: 5 } });
    expect([200, 201]).toContain(ajuste.statusCode);
  });
});
