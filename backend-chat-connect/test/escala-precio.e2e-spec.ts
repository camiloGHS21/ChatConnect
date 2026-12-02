import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { BadRequestException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { EscalaPrecioController } from '../src/escala-precio/controllers/escala-precio.controller.js';
import { EscalaPrecioRepository } from '../src/escala-precio/repositories/escala-precio.repository.js';
import { JwtAuthGuard } from '../src/login/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/login/guards/roles.guard.js';
import { createHttpApp, mockMethods, TEST_JWT_SECRET } from './test-utils/http-app.js';

const como = (rol: string, empresa = 4) => ({
  authorization: `Bearer ${jwt.sign({ sub: 11, empresa_id: empresa, rol }, TEST_JWT_SECRET, { expiresIn: '1h' })}`,
});

describe('Escalas de precio — HTTP (RF-06)', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof mockMethods<'listar' | 'reemplazar' | 'calcular'>>;

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    repo = mockMethods('listar', 'reemplazar', 'calcular');
    app = await createHttpApp(EscalaPrecioController, [{ provide: EscalaPrecioRepository, useValue: repo }], {
      globalGuards: [JwtAuthGuard, RolesGuard],
    });
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('el asesor no accede (403) y sin sesión responde 401', async () => {
    for (const [method, url] of [['GET', '/escalas-precio/producto/5'], ['PUT', '/escalas-precio/producto/5'], ['GET', '/escalas-precio/producto/5/calcular?cantidad=1']] as const) {
      const r = await app.inject({ method, url, headers: como('asesor'), payload: { escalas: [] } });
      expect(r.statusCode, `${method} ${url}`).toBe(403);
    }
    expect((await app.inject({ url: '/escalas-precio/producto/5' })).statusCode).toBe(401);
    expect(Object.values(repo).every((fn) => !fn.mock.calls.length)).toBe(true);
  });

  it('el administrador lista las escalas de su empresa (ignora ?empresa_id ajeno)', async () => {
    repo.listar.mockResolvedValue([{ id: 1 }]);
    const r = await app.inject({ url: '/escalas-precio/producto/5?empresa_id=99', headers: como('administrador', 4) });
    expect(r.json()).toEqual([{ id: 1 }]);
    expect(repo.listar).toHaveBeenCalledExactlyOnceWith(4, 5);
  });

  it('reemplaza las escalas con el cuerpo recibido', async () => {
    const escalas = [{ lista_precio_id: 1, cantidad_minima: 1, cantidad_maxima: 9, precio: 1000 }];
    repo.reemplazar.mockResolvedValue(escalas);
    const r = await app.inject({ method: 'PUT', url: '/escalas-precio/producto/5', headers: como('administrador', 4), payload: { escalas } });
    expect(r.statusCode).toBe(200);
    expect(repo.reemplazar).toHaveBeenCalledExactlyOnceWith(4, 5, escalas);
  });

  it('propaga validaciones como 400 y rechaza un id no numérico', async () => {
    repo.reemplazar.mockRejectedValueOnce(new BadRequestException('Las escalas 1 y 2 se cruzan'));
    const r = await app.inject({ method: 'PUT', url: '/escalas-precio/producto/5', headers: como('administrador'), payload: { escalas: [] } });
    expect(r.statusCode).toBe(400);
    expect((await app.inject({ url: '/escalas-precio/producto/abc', headers: como('administrador') })).statusCode).toBe(400);
  });

  it('calcula el precio aplicable pasando cantidad y lista', async () => {
    repo.calcular.mockResolvedValue({ precio: 900, origen: 'escala' });
    const r = await app.inject({ url: '/escalas-precio/producto/5/calcular?cantidad=20&lista_precio_id=2', headers: como('administrador', 4) });
    expect(r.json()).toMatchObject({ precio: 900 });
    expect(repo.calcular).toHaveBeenCalledExactlyOnceWith(4, 5, { cantidad: '20', listaPrecioId: '2' });
  });
});
