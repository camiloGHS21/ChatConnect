import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import jwt from 'jsonwebtoken';
import { JwtAuthGuard } from '../src/login/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/login/guards/roles.guard.js';
import { ProductoController } from '../src/producto/controllers/producto.controller.js';
import { ProductoRepository } from '../src/producto/repositories/producto.repository.js';
import { RetencionRepository } from '../src/producto/repositories/retencion.repository.js';
import { createHttpApp, mockMethods, TEST_JWT_SECRET } from './test-utils/http-app.js';

const como = (rol: string) => ({
  authorization: `Bearer ${jwt.sign({ sub: 11, empresa_id: 4, rol }, TEST_JWT_SECRET, { expiresIn: '1h' })}`,
});

describe('Roles sobre el catálogo real — el asesor no gestiona productos', () => {
  let app: NestFastifyApplication;
  let repo: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    const metodos = Object.getOwnPropertyNames(ProductoRepository.prototype).filter((m) => m !== 'constructor');
    repo = Object.fromEntries(metodos.map((m) => [m, vi.fn().mockResolvedValue({ ok: true })]));
    app = await createHttpApp(
      ProductoController,
      [
        { provide: ProductoRepository, useValue: repo },
        { provide: RetencionRepository, useValue: mockMethods('actualizarEstado') },
      ],
      { globalGuards: [JwtAuthGuard, RolesGuard] },
    );
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it.each([
    ['GET', '/productos'],
    ['GET', '/productos/5'],
    ['GET', '/productos/catalogos'],
    ['GET', '/productos/siguiente-codigo'],
    ['GET', '/productos/configuraciones/catalogos'],
    ['POST', '/productos'],
    ['PUT', '/productos/5'],
    ['PATCH', '/productos/5'],
    ['DELETE', '/productos/5'],
    ['DELETE', '/productos/todos'],
    ['POST', '/productos/eliminar-todos'],
    ['POST', '/productos/5/sync-meta'],
    ['POST', '/productos/categorias'],
    ['POST', '/productos/marcas'],
    ['PATCH', '/productos/configuraciones/impuestos/2'],
    ['POST', '/productos/colecciones'],
  ] as const)('el asesor recibe 403 en %s %s', async (method, url) => {
    const r = await app.inject({ method, url, headers: como('asesor'), payload: {} });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toMatchObject({ code: 'ROLE_FORBIDDEN' });
    expect(Object.values(repo).every((fn) => !fn.mock.calls.length)).toBe(true);
  });

  it.each([
    ['GET', '/productos/colecciones'],
    ['GET', '/productos/chat/catalogo-disponible'],
    ['GET', '/productos/chat/conversaciones'],
    ['GET', '/productos/departamentos'],
    ['POST', '/productos/chat/conversaciones/1/enviar-texto'],
    ['PATCH', '/productos/chat/conversaciones/1/modo'],
    ['POST', '/productos/chat/conversaciones/1/enviar-producto'],
    ['POST', '/productos/colecciones/enviar-whatsapp'],
  ] as const)('pero el asesor sí atiende el chat: %s %s no se bloquea', async (method, url) => {
    const r = await app.inject({ method, url, headers: como('asesor'), payload: { texto: 'hola', modo: 'humano' } });
    expect(r.statusCode, `${method} ${url}`).not.toBe(403);
    expect(r.statusCode).not.toBe(401);
  });

  it.each([['GET', '/productos'], ['POST', '/productos'], ['DELETE', '/productos/5'], ['GET', '/productos/catalogos']] as const)(
    'el administrador sí puede: %s %s',
    async (method, url) => {
      const r = await app.inject({ method, url, headers: como('Administrador'), payload: {} });
      expect(r.statusCode).not.toBe(403);
      expect(r.statusCode).not.toBe(401);
    },
  );
});
