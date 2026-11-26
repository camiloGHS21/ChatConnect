import { BadRequestException, Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatCatalogoRepository } from './chat-catalogo.repository.js';
import type { ChatWhatsappRepository } from './chat-whatsapp.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';

const empresaId = 7;
const conversacionId = 42;
const codigoInterno = 'FER-TEST-001';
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

const senders = [
  {
    method: 'enviarProductoChat',
    interactiveType: 'product',
    send: (repository: ChatCatalogoRepository) =>
      repository.enviarProductoChat(
        conversacionId,
        { codigo_interno: codigoInterno },
        empresaId,
      ),
  },
  {
    method: 'enviarCategoriasChat',
    interactiveType: 'product_list',
    send: (repository: ChatCatalogoRepository) =>
      repository.enviarCategoriasChat(
        conversacionId,
        { categoria_ids: [3] },
        empresaId,
      ),
  },
  {
    method: 'enviarColeccionWhatsApp',
    interactiveType: 'product_list',
    send: (repository: ChatCatalogoRepository) =>
      repository.enviarColeccionWhatsApp(
        {
          telefono: '+57 300 123 4567',
          nombreColeccion: 'Herramientas',
          coleccionId: 'collection-test',
          tipoMensaje: 'product_list',
          retailerIds: [codigoInterno],
          conversacionId,
        },
        empresaId,
      ),
  },
];

describe.each(senders)(
  '$method: external_message_id',
  ({ send, interactiveType }) => {
    const query =
      vi.fn<(sql: string, parameters?: unknown[]) => Promise<unknown[]>>();
    const fetchMock = vi.fn<typeof fetch>();
    const getMetaCatalogContext = vi.fn();
    const verificarVentanaServicio24h = vi.fn();
    let repository: ChatCatalogoRepository;

    beforeEach(() => {
      vi.resetAllMocks();
      vi.stubGlobal('fetch', fetchMock);
      vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      getMetaCatalogContext.mockResolvedValue({
        metaToken: 'test-token',
        apiVersion: 'v21.0',
        catalogId: 'catalog-test',
        phoneId: 'phone-test',
      });
      verificarVentanaServicio24h.mockResolvedValue({ activa: true });
      query.mockImplementation(async (sql) => {
        if (/FROM public\.producto/.test(sql)) {
          return [
            {
              id_producto: 9,
              codigo_interno: codigoInterno,
              nombre: 'Martillo',
              precio: 25000,
              fb_product_id: 'meta-product-test',
              id_categoria: 3,
              categoria: 'Herramientas',
            },
          ];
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
      repository = new ChatCatalogoRepository(
        { query } as unknown as DataSource,
        { getMetaCatalogContext } as unknown as MetaCatalogRepository,
        { verificarVentanaServicio24h } as unknown as ChatWhatsappRepository,
      );
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it.each(['wamid.catalogo-test', '  wamid.catalogo-test  '])(
      'persiste el mismo ID %j en metadata, quinto parámetro y external_message_id',
      async (wamid) => {
        fetchMock.mockResolvedValue(
          new Response(JSON.stringify({ messages: [{ id: wamid }] }), {
            status: 200,
          }),
        );

        const result = await send(repository);

        expect(result).toMatchObject({ ok: true, wamid });
        expect(getMetaCatalogContext).toHaveBeenCalledExactlyOnceWith(
          empresaId,
        );
        expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
          'https://graph.facebook.com/v21.0/phone-test/messages',
          expect.objectContaining({ method: 'POST' }),
        );
        const payload = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
        expect(payload).toMatchObject({
          type: 'interactive',
          interactive: { type: interactiveType },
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
          /VALUES\s*\(\$1, \$2, 'outbound', 'interactive', \$3, \$4, \$5, NOW\(\)\)/,
        );
        expect(parameters).toHaveLength(5);
        expect(parameters!.slice(0, 2)).toEqual([empresaId, conversacionId]);
        const metadata = JSON.parse(parameters![3] as string);
        expect(metadata).toMatchObject({
          wamid,
          tipo_interactivo: interactiveType,
        });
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

        const error = await send(repository).then(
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
  },
);
