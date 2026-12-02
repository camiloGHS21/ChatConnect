import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHmac } from 'node:crypto';
import { JwtAuthGuard } from '../src/login/guards/jwt-auth.guard.js';
import { MetaWebhookController } from '../src/meta-whatsapp/controllers/meta-webhook.controller.js';
import { MetaWebhookRepository } from '../src/meta-whatsapp/repositories/meta-webhook.repository.js';
import { createHttpApp, TEST_JWT_SECRET } from './test-utils/http-app.js';

// typeorm no carga sus decoradores bajo Vitest en este entorno (falla igual empresa.controller.spec).
vi.mock('../src/meta-whatsapp/repositories/meta-canal.repository.js', () => ({ MetaCanalRepository: class {} }));
Reflect.defineMetadata('design:paramtypes', [Object, Object, Reflector], ThrottlerGuard);

const firmar = (cuerpo: string, secreto = 'SEC') => `sha256=${createHmac('sha256', secreto).update(cuerpo).digest('hex')}`;

describe('Webhook de Meta — HTTP público autenticado por token y firma', () => {
  let app: NestFastifyApplication;
  const obtenerPorPhoneNumberId = vi.fn();
  const anotar = vi.fn();

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    vi.stubEnv('META_APP_SECRET', 'SEC');
    vi.stubEnv('META_WEBHOOK_VERIFY_TOKEN', 'VERIFY-123');
    obtenerPorPhoneNumberId.mockReset().mockResolvedValue({ id: 4, configuracion: {} });
    anotar.mockReset();
    const repo = new MetaWebhookRepository({ obtenerPorPhoneNumberId, anotar } as never);
    app = await createHttpApp(MetaWebhookController, [{ provide: MetaWebhookRepository, useValue: repo }], {
      globalGuards: [JwtAuthGuard],
      rawBody: true,
    });
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('responde el handshake del GET con el challenge en texto plano y SIN exigir JWT', async () => {
    const r = await app.inject({ url: '/meta-whatsapp/webhook?hub.mode=subscribe&hub.verify_token=VERIFY-123&hub.challenge=555111' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toBe('555111');
    expect(r.headers['content-type']).toContain('text/plain');
  });

  it('rechaza con 403 un token de verificación incorrecto', async () => {
    const r = await app.inject({ url: '/meta-whatsapp/webhook?hub.mode=subscribe&hub.verify_token=malo&hub.challenge=1' });
    expect(r.statusCode).toBe(403);
  });

  const payload = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PH1' }, messages: [{ id: 'm' }] } }] }],
  });
  const post = (cuerpo: string, firma?: string) =>
    app.inject({ method: 'POST', url: '/meta-whatsapp/webhook', headers: { 'content-type': 'application/json', ...(firma ? { 'x-hub-signature-256': firma } : {}) }, payload: cuerpo });

  it('procesa un POST con firma válida calculada sobre el cuerpo en bruto', async () => {
    const r = await post(payload, firmar(payload));
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ received: true, procesados: 1 });
    expect(anotar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['sin firma', undefined],
    ['con firma de otro secreto', firmar(payload, 'AJENO')],
    ['con firma de otro cuerpo', firmar(`${payload} `)],
  ])('rechaza con 403 un POST %s y no toca la base de datos', async (_caso, firma) => {
    const r = await post(payload, firma);
    expect(r.statusCode).toBe(403);
    expect(obtenerPorPhoneNumberId).not.toHaveBeenCalled();
    expect(anotar).not.toHaveBeenCalled();
  });

  it('no está sujeto al límite de 30 peticiones/min (el tráfico viene de Meta)', async () => {
    const firma = firmar(payload);
    const codigos = new Set<number>();
    for (let i = 0; i < 35; i++) codigos.add((await post(payload, firma)).statusCode);
    expect([...codigos]).toEqual([200]);
  });
});
