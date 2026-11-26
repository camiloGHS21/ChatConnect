import { BadRequestException, Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatWhatsappRepository } from './chat-whatsapp.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';

const empresaId = 7;
const conversacionId = 42;
const texto = '  Hola desde el CRM  ';
const invalidResponses = [
  { label: 'messages ausente', response: {} },
  { label: 'messages vacío', response: { messages: [] } },
  { label: 'id ausente', response: { messages: [{}] } },
  { label: 'id null', response: { messages: [{ id: null }] } },
  { label: 'id vacío', response: { messages: [{ id: '' }] } },
  { label: 'id con espacios', response: { messages: [{ id: ' \t\n ' }] } },
  { label: 'id numérico', response: { messages: [{ id: 123 }] } },
  { label: 'id booleano', response: { messages: [{ id: true }] } },
  { label: 'id objeto', response: { messages: [{ id: {} }] } },
  { label: 'id array', response: { messages: [{ id: ['wamid.test'] }] } },
];

describe('enviarMensajeTextoChat: external_message_id', () => {
  const query =
    vi.fn<(sql: string, parameters?: unknown[]) => Promise<unknown[]>>();
  const fetchMock = vi.fn<typeof fetch>();
  const getMetaCatalogContext = vi.fn();
  let repository: ChatWhatsappRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    getMetaCatalogContext.mockResolvedValue({
      metaToken: 'test-token',
      apiVersion: 'v21.0',
      phoneId: 'phone-test',
    });
    query.mockImplementation(async (sql) => {
      if (/SELECT MAX\(created_at\)/.test(sql)) {
        return [{ ultimo_mensaje_cliente_at: new Date().toISOString() }];
      }
      if (/SELECT t\.whatsapp/.test(sql)) {
        return [{ whatsapp: '+57 300 123 4567', telefono: null }];
      }
      if (/INSERT INTO public\.mensaje/.test(sql)) {
        return [{ id_mensaje: 101, created_at: '2026-10-06T12:00:00Z' }];
      }
      if (/UPDATE public\.conversacion/.test(sql)) return [];
      throw new Error(`Consulta inesperada en la prueba: ${sql}`);
    });
    repository = new ChatWhatsappRepository(
      { query } as unknown as DataSource,
      { getMetaCatalogContext } as unknown as MetaCatalogRepository,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(['wamid.texto-test', '  wamid.texto-test  '])(
    'persiste el mismo ID %j en metadata, quinto parámetro y external_message_id',
    async (wamid) => {
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify({ messages: [{ id: wamid }] }), {
          status: 200,
        }),
      );

      const result = await repository.enviarMensajeTextoChat(
        conversacionId,
        texto,
        empresaId,
      );

      expect(result).toMatchObject({
        ok: true,
        id: 101,
        wamid,
        texto: texto.trim(),
      });
      expect(getMetaCatalogContext).toHaveBeenCalledExactlyOnceWith(empresaId);
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        'https://graph.facebook.com/v21.0/phone-test/messages',
        expect.objectContaining({ method: 'POST' }),
      );
      const payload = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
      expect(payload).toMatchObject({
        type: 'text',
        text: { body: texto.trim() },
      });

      const inserts = query.mock.calls.filter(([sql]) =>
        /INSERT\s+INTO/i.test(sql),
      );
      expect(inserts).toHaveLength(1);
      const [sql, parameters] = inserts[0];
      expect(sql).toMatch(
        /INSERT INTO public\.mensaje\s*\(empresa_id, conversacion_id, direccion, tipo, contenido, metadata, external_message_id, created_at\)/,
      );
      expect(sql).toMatch(
        /VALUES\s*\(\$1, \$2, 'outbound', 'text', \$3, \$4, \$5, NOW\(\)\)/,
      );
      expect(parameters).toHaveLength(5);
      expect(parameters!.slice(0, 3)).toEqual([
        empresaId,
        conversacionId,
        texto.trim(),
      ]);
      const metadata = JSON.parse(parameters![3] as string);
      expect(metadata).toEqual({ wamid, origen: 'crm_asesor' });
      expect(parameters![4]).toBe(wamid);
      expect(parameters![4]).toBe(metadata.wamid);
    },
  );

  it.each(invalidResponses)(
    'rechaza $label sin INSERT ni UPDATE',
    async ({ response }) => {
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify(response), { status: 200 }),
      );

      const error = await repository
        .enviarMensajeTextoChat(conversacionId, texto, empresaId)
        .then(
          () => {
            throw new Error('Se esperaba rechazo del ID inválido');
          },
          (reason: unknown) => reason,
        );

      expect(error).toBeInstanceOf(BadRequestException);
      expect(error).toHaveProperty(
        'message',
        expect.stringContaining(
          'Meta no devolvió un identificador válido de mensaje',
        ),
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(
        query.mock.calls.filter(([sql]) => /INSERT\s+INTO/i.test(sql)),
      ).toEqual([]);
      expect(
        query.mock.calls.filter(([sql]) => /UPDATE\s+/i.test(sql)),
      ).toEqual([]);
    },
  );
});
