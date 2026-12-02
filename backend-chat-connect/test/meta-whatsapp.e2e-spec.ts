import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { BadGatewayException, BadRequestException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { JwtAuthGuard } from '../src/login/guards/jwt-auth.guard.js';
import { MetaWhatsappController } from '../src/meta-whatsapp/controllers/meta-whatsapp.controller.js';
import { MetaWhatsappRepository } from '../src/meta-whatsapp/repositories/meta-whatsapp.repository.js';
import { createHttpApp, mockMethods, TEST_JWT_SECRET } from './test-utils/http-app.js';

// typeorm no carga sus decoradores bajo Vitest en este entorno (falla igual empresa.controller.spec).
vi.mock('../src/meta-whatsapp/repositories/meta-canal.repository.js', () => ({ MetaCanalRepository: class {} }));

// Sin emitDecoratorMetadata el ThrottlerGuard real no resuelve su Reflector; se declara el token
// (mismo criterio que usa createHttpApp para los controladores) para montar los guards de producción.
Reflect.defineMetadata('design:paramtypes', [Object, Object, Reflector], ThrottlerGuard);

const auth = (empresa = 4) => ({
  authorization: `Bearer ${jwt.sign({ sub: 7, empresa_id: empresa }, TEST_JWT_SECRET, { expiresIn: '1h' })}`,
});

describe('Meta WhatsApp HTTP — flujo de verificación (JWT + empresa del token)', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () =>
    mockMethods('obtenerConfigPublica', 'obtenerEstado', 'diagnosticar', 'vincular', 'solicitarCodigo', 'verificarCodigo', 'registrar', 'suscribirWebhooks', 'enviarPrueba');

  beforeEach(async () => {
    vi.stubEnv('JWT_SECRET', TEST_JWT_SECRET);
    repo = makeRepo();
    app = await createHttpApp(MetaWhatsappController, [{ provide: MetaWhatsappRepository, useValue: repo }], {
      globalGuards: [JwtAuthGuard],
    });
  });
  afterEach(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it.each([
    ['GET', '/meta-whatsapp/config'],
    ['GET', '/meta-whatsapp/estado'],
    ['GET', '/meta-whatsapp/diagnostico'],
    ['POST', '/meta-whatsapp/vincular'],
    ['POST', '/meta-whatsapp/solicitar-codigo'],
    ['POST', '/meta-whatsapp/verificar-codigo'],
    ['POST', '/meta-whatsapp/registrar'],
    ['POST', '/meta-whatsapp/suscribir-webhooks'],
    ['POST', '/meta-whatsapp/mensaje-prueba'],
  ] as const)('%s %s exige sesión', async (method, url) => {
    const response = await app.inject({ method, url, payload: {} });
    expect(response.statusCode).toBe(401);
    expect(Object.values(repo).every((fn) => !fn.mock.calls.length)).toBe(true);
  });

  it('entrega app_id y config_id para Embedded Signup', async () => {
    repo.obtenerConfigPublica.mockReturnValue({ app_id: 'APP', embedded_signup_config_id: 'CFG', listo: true });
    const response = await app.inject({ url: '/meta-whatsapp/config', headers: auth() });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ app_id: 'APP', embedded_signup_config_id: 'CFG' });
  });

  it('opera siempre sobre la empresa del token, ignorando ?empresa_id ajeno', async () => {
    repo.obtenerEstado.mockResolvedValue({ canal: null });
    await app.inject({ url: '/meta-whatsapp/estado?empresa_id=99', headers: auth(4) });
    expect(repo.obtenerEstado).toHaveBeenCalledExactlyOnceWith(4);
  });

  it('recorre el flujo completo: vincular → código → verificar → registrar → webhooks → prueba', async () => {
    repo.vincular.mockResolvedValue({ pasos: { vinculado: true } });
    repo.solicitarCodigo.mockResolvedValue({ success: true, metodo: 'VOICE' });
    repo.verificarCodigo.mockResolvedValue({ success: true });
    repo.registrar.mockResolvedValue({ success: true });
    repo.suscribirWebhooks.mockResolvedValue({ success: true, confirmada: true });
    repo.enviarPrueba.mockResolvedValue({ success: true, wamid: 'wamid.X' });
    const headers = auth(4);

    const paso = (url: string, payload?: object) => app.inject({ method: 'POST', url, headers, payload });
    expect((await paso('/meta-whatsapp/vincular', { phone_number_id: 'PH1' })).statusCode).toBe(200);
    expect((await paso('/meta-whatsapp/solicitar-codigo', { code_method: 'VOICE', language: 'es' })).statusCode).toBe(200);
    expect((await paso('/meta-whatsapp/verificar-codigo', { code: '123456' })).statusCode).toBe(200);
    expect((await paso('/meta-whatsapp/registrar', { pin: '246810' })).statusCode).toBe(200);
    expect((await paso('/meta-whatsapp/suscribir-webhooks')).statusCode).toBe(200);
    const prueba = await paso('/meta-whatsapp/mensaje-prueba', { to: '573001112233' });
    expect(prueba.json()).toMatchObject({ wamid: 'wamid.X' });

    expect(repo.vincular).toHaveBeenCalledWith(4, { phone_number_id: 'PH1' });
    expect(repo.solicitarCodigo).toHaveBeenCalledWith(4, { code_method: 'VOICE', language: 'es' });
    expect(repo.verificarCodigo).toHaveBeenCalledWith(4, { code: '123456' });
    expect(repo.registrar).toHaveBeenCalledWith(4, { pin: '246810' });
    expect(repo.suscribirWebhooks).toHaveBeenCalledWith(4);
    expect(repo.enviarPrueba).toHaveBeenCalledWith(4, { to: '573001112233' });
  });

  it('propaga validaciones (400) y caídas de Meta (502) tal como las lanza el repositorio', async () => {
    repo.verificarCodigo.mockRejectedValueOnce(new BadRequestException('El código de verificación debe tener 6 dígitos'));
    const invalido = await app.inject({ method: 'POST', url: '/meta-whatsapp/verificar-codigo', headers: auth(), payload: { code: '1' } });
    expect(invalido.statusCode).toBe(400);

    repo.enviarPrueba.mockRejectedValueOnce(new BadGatewayException({ error: 'Meta caído', code: 'META_UNAVAILABLE' }));
    const caido = await app.inject({ method: 'POST', url: '/meta-whatsapp/mensaje-prueba', headers: auth(), payload: { to: '573001112233' } });
    expect(caido.statusCode).toBe(502);
    expect(caido.json()).toMatchObject({ code: 'META_UNAVAILABLE' });
  });

  it('limita a 5 por minuto los pasos que envían SMS/llamadas o mensajes reales', () => {
    // La respuesta 429 la arma el ThrottlerGuard real; aquí se comprueba la política declarada por ruta.
    for (const ruta of ['solicitarCodigo', 'verificarCodigo', 'registrar', 'mensajePrueba'] as const) {
      const handler = MetaWhatsappController.prototype[ruta];
      expect([ruta, Reflect.getMetadata('THROTTLER:LIMITdefault', handler), Reflect.getMetadata('THROTTLER:TTLdefault', handler)]).toEqual([ruta, 5, 60_000]);
    }
  });
});
