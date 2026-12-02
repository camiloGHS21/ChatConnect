import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSsrLoader } from '../test-utils/viteSsr.js';

let ssr;
let service;
let mensajeDeError;
let HttpClient;
const llamadas = [];

before(async () => {
  ssr = await createSsrLoader();
  ({ default: HttpClient } = await ssr.load('/src/helpers/httpClient.js'));
  ({ default: service, mensajeDeError } = await ssr.load('/src/services/metaWhatsappService.js'));
  for (const metodo of ['get', 'post']) {
    HttpClient[metodo] = async (url, body) => {
      llamadas.push({ metodo, url, body });
      return { data: { ok: true } };
    };
  }
});
after(() => ssr.close());
beforeEach(() => { llamadas.length = 0; });

test('cada paso del flujo llama a su endpoint sin enviar empresa_id', async () => {
  await service.config();
  await service.estado();
  await service.diagnostico();
  await service.vincular({ code: 'C', waba_id: 'W' });
  await service.solicitarCodigo({ code_method: 'VOICE' });
  await service.verificarCodigo('123456');
  await service.registrar('246810');
  await service.suscribirWebhooks();
  await service.enviarPrueba({ to: '573001112233' });
  assert.deepEqual(llamadas, [
    { metodo: 'get', url: '/meta-whatsapp/config', body: undefined },
    { metodo: 'get', url: '/meta-whatsapp/estado', body: undefined },
    { metodo: 'get', url: '/meta-whatsapp/diagnostico', body: undefined },
    { metodo: 'post', url: '/meta-whatsapp/vincular', body: { code: 'C', waba_id: 'W' } },
    { metodo: 'post', url: '/meta-whatsapp/solicitar-codigo', body: { code_method: 'VOICE', language: 'es' } },
    { metodo: 'post', url: '/meta-whatsapp/verificar-codigo', body: { code: '123456' } },
    { metodo: 'post', url: '/meta-whatsapp/registrar', body: { pin: '246810' } },
    { metodo: 'post', url: '/meta-whatsapp/suscribir-webhooks', body: undefined },
    { metodo: 'post', url: '/meta-whatsapp/mensaje-prueba', body: { to: '573001112233', tipo: 'template', texto: undefined } },
  ]);
  assert.ok(llamadas.every((l) => !l.url.includes('empresa_id')));
});

test('mensajeDeError prioriza el detalle de la API y cae a mensajes por defecto', () => {
  assert.equal(mensajeDeError({ response: { data: { error: 'Código incorrecto', code: 'META_ERROR' } } }), 'Código incorrecto');
  assert.equal(mensajeDeError({ response: { data: { message: ['a', 'b'] } } }), 'a, b');
  assert.equal(mensajeDeError({ response: { data: {} } }, 'por defecto'), 'por defecto');
  assert.equal(mensajeDeError({ message: 'Network Error' }), 'Network Error');
});
