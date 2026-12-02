import { ForbiddenException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaWebhookRepository } from './meta-webhook.repository.js';

// typeorm no carga sus decoradores bajo Vitest en este entorno; la fachada solo necesita un doble.
vi.mock('./meta-canal.repository.js', () => ({ MetaCanalRepository: class {} }));

const firmar = (cuerpo: string, secreto = 'SEC') => `sha256=${createHmac('sha256', secreto).update(cuerpo).digest('hex')}`;
const evento = (valor: object) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'PH1' }, ...valor } }] }],
});

describe('MetaWebhookRepository', () => {
  const obtenerPorPhoneNumberId = vi.fn();
  const anotar = vi.fn();
  let repo: MetaWebhookRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('META_APP_SECRET', 'SEC');
    vi.stubEnv('META_WEBHOOK_VERIFY_TOKEN', 'VERIFY-123');
    repo = new MetaWebhookRepository({ obtenerPorPhoneNumberId, anotar } as never);
  });
  afterEach(() => vi.unstubAllEnvs());

  describe('verificación (GET)', () => {
    it('devuelve el challenge cuando modo y token coinciden', () => {
      expect(repo.verificarSuscripcion('subscribe', 'VERIFY-123', '987654')).toBe('987654');
    });

    it.each([
      ['token incorrecto', 'subscribe', 'otro', '1'],
      ['modo incorrecto', 'unsubscribe', 'VERIFY-123', '1'],
      ['sin challenge', 'subscribe', 'VERIFY-123', undefined],
      ['sin token', 'subscribe', undefined, '1'],
    ])('rechaza con 403: %s', (_caso, modo, token, desafio) => {
      expect(() => repo.verificarSuscripcion(modo, token, desafio)).toThrow(ForbiddenException);
    });

    it('rechaza todo si el servidor no tiene token configurado', () => {
      vi.stubEnv('META_WEBHOOK_VERIFY_TOKEN', '');
      expect(() => repo.verificarSuscripcion('subscribe', '', '1')).toThrow(/META_WEBHOOK_VERIFY_TOKEN/);
    });
  });

  describe('firma (POST)', () => {
    const cuerpo = JSON.stringify(evento({}));

    it('acepta la firma HMAC-SHA256 del cuerpo exacto', () => {
      expect(repo.firmaValida(Buffer.from(cuerpo), firmar(cuerpo))).toBe(true);
    });

    it.each([
      ['firmada con otro secreto', firmar(cuerpo, 'AJENO')],
      ['sin prefijo sha256=', firmar(cuerpo).slice(7)],
      ['de otro cuerpo', firmar(`${cuerpo} `)],
      ['truncada', firmar(cuerpo).slice(0, -4)],
      ['ausente', undefined],
    ])('rechaza una firma %s', (_caso, cabecera) => {
      expect(repo.firmaValida(Buffer.from(cuerpo), cabecera)).toBe(false);
    });

    it('falla cerrado sin cuerpo en bruto o sin META_APP_SECRET', () => {
      expect(repo.firmaValida(undefined, firmar(cuerpo))).toBe(false);
      vi.stubEnv('META_APP_SECRET', '');
      expect(repo.firmaValida(Buffer.from(cuerpo), firmar(cuerpo, ''))).toBe(false);
    });
  });

  describe('procesar', () => {
    it('anota la actividad recibida en el canal del Phone Number ID', async () => {
      obtenerPorPhoneNumberId.mockResolvedValue({ id: 4, configuracion: {} });
      const r = await repo.procesar(evento({ messages: [{ id: 'm1' }, { id: 'm2' }], statuses: [] }));
      expect(r).toEqual({ procesados: 1 });
      expect(obtenerPorPhoneNumberId).toHaveBeenCalledWith('PH1');
      expect(anotar).toHaveBeenCalledWith(expect.anything(), { ultimo_webhook: expect.objectContaining({ mensajes: 2, estados: 0 }) });
    });

    it('actualiza la entrega del mensaje de prueba cuando llega su estado', async () => {
      obtenerPorPhoneNumberId.mockResolvedValue({ id: 4, configuracion: { ultima_prueba: { wamid: 'wamid.X', tipo: 'template' } } });
      await repo.procesar(evento({ statuses: [{ id: 'wamid.OTRO', status: 'sent' }, { id: 'wamid.X', status: 'delivered' }] }));
      expect(anotar.mock.calls[0][1].ultima_prueba).toMatchObject({ wamid: 'wamid.X', tipo: 'template', estado: 'delivered' });
    });

    it('registra el motivo cuando la entrega falla', async () => {
      obtenerPorPhoneNumberId.mockResolvedValue({ id: 4, configuracion: { ultima_prueba: { wamid: 'wamid.X' } } });
      await repo.procesar(evento({ statuses: [{ id: 'wamid.X', status: 'failed', errors: [{ title: 'Re-engagement message' }] }] }));
      expect(anotar.mock.calls[0][1].ultima_prueba).toMatchObject({ estado: 'failed', error: 'Re-engagement message' });
    });

    it('ignora números desconocidos, otros campos y payloads ajenos a WhatsApp', async () => {
      obtenerPorPhoneNumberId.mockResolvedValue(null);
      await expect(repo.procesar(evento({ messages: [{}] }))).resolves.toEqual({ procesados: 0 });
      await expect(repo.procesar({ object: 'page', entry: [] })).resolves.toEqual({ procesados: 0 });
      await expect(repo.procesar(null)).resolves.toEqual({ procesados: 0 });
      await expect(
        repo.procesar({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'account_update', value: {} }] }] }),
      ).resolves.toEqual({ procesados: 0 });
      expect(anotar).not.toHaveBeenCalled();
    });
  });
});
