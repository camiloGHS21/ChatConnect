import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import jwt from 'jsonwebtoken';
import { ChatNotaController } from '../src/chat-nota/controllers/chat-nota.controller.js';
import { ChatNotaRepository } from '../src/chat-nota/repositories/chat-nota.repository.js';
import { JwtAuthGuard } from '../src/login/guards/jwt-auth.guard.js';
import { createHttpApp, mockMethods, TEST_JWT_SECRET } from './test-utils/http-app.js';

// Sin emitDecoratorMetadata el ThrottlerGuard real no resuelve su Reflector en este entorno.
Reflect.defineMetadata('design:paramtypes', [Object, Object, Reflector], ThrottlerGuard);
const auth = (empresa = 4, sub = 11) => ({ authorization: `Bearer ${jwt.sign({ sub, empresa_id: empresa, rol: 'asesor' }, TEST_JWT_SECRET, { expiresIn: '1h' })}` });

describe('Notas internas del chat — HTTP (RF-22)', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof mockMethods<'crear'>>;

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    repo = mockMethods('crear');
    app = await createHttpApp(ChatNotaController, [{ provide: ChatNotaRepository, useValue: repo }], { globalGuards: [JwtAuthGuard] });
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('exige sesión', async () => {
    const r = await app.inject({ method: 'POST', url: '/chat-notas/conversaciones/5', payload: { texto: 'hola' } });
    expect(r.statusCode).toBe(401);
    expect(repo.crear).not.toHaveBeenCalled();
  });

  it('un asesor crea una nota con la empresa y el usuario del token (ignora ?empresa_id ajeno)', async () => {
    repo.crear.mockResolvedValue({ id: 1, emisor: 'nota', texto: 'hola' });
    const r = await app.inject({ method: 'POST', url: '/chat-notas/conversaciones/5?empresa_id=99', headers: auth(4, 11), payload: { texto: 'hola' } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ emisor: 'nota' });
    expect(repo.crear).toHaveBeenCalledExactlyOnceWith(4, 5, 'hola', 11);
  });

  it('rechaza un id de conversación no numérico y propaga validaciones', async () => {
    expect((await app.inject({ method: 'POST', url: '/chat-notas/conversaciones/abc', headers: auth(), payload: { texto: 'x' } })).statusCode).toBe(400);
    repo.crear.mockRejectedValueOnce(new BadRequestException('La nota no puede estar vacía'));
    expect((await app.inject({ method: 'POST', url: '/chat-notas/conversaciones/5', headers: auth(), payload: { texto: ' ' } })).statusCode).toBe(400);
  });
});
