import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatWhatsappRepository } from './chat-whatsapp.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';

const empresaId = 7;
const terceroId = 23;
const conversacionId = 42;
const canalId = 9;
const modos = ['ia', 'humano'] as const;
const normalizeSql = (sql: string) => sql.replace(/\s+/g, ' ').trim();

function conversacionRow(modo: (typeof modos)[number]) {
  return {
    id: String(conversacionId),
    tercero_id: String(terceroId),
    empresa_id: empresaId,
    modo,
    estado: 'activa',
    nombre: 'Cliente de prueba',
    whatsapp: '3001234567',
    ultimo_mensaje: 'Hola',
    hora_ultimo_mensaje: '2026-10-06T12:00:00Z',
    ultimo_mensaje_cliente_at: null,
  };
}

describe('ChatWhatsappRepository: modo de atención', () => {
  const query =
    vi.fn<(sql: string, parameters?: unknown[]) => Promise<unknown[]>>();
  const fetchMock = vi.fn<typeof fetch>();
  const getMetaCatalogContext = vi.fn();
  let repository: ChatWhatsappRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    query.mockRejectedValue(new Error('Consulta no prevista en la prueba'));
    fetchMock.mockRejectedValue(new Error('No se permite acceso a la red'));
    getMetaCatalogContext.mockRejectedValue(new Error('Meta no debe usarse'));
    vi.stubGlobal('fetch', fetchMock);
    repository = new ChatWhatsappRepository(
      { query } as unknown as DataSource,
      { getMetaCatalogContext } as unknown as MetaCatalogRepository,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getMetaCatalogContext).not.toHaveBeenCalled();
  });

  function expectSoloLecturas() {
    for (const [sql] of query.mock.calls) {
      expect(normalizeSql(sql)).toMatch(/^SELECT\b/i);
      expect(sql).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i);
    }
  }

  it.each([
    { caso: 'devuelta por la consulta de conversaciones', fallback: false },
    { caso: 'devuelta por el fallback', fallback: true },
  ])('crea una conversación en ia $caso', async ({ fallback }) => {
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id_tercero: terceroId,
          nombre: 'Cliente',
          apellido: 'de prueba',
          whatsapp: '3001234567',
        },
      ])
      .mockResolvedValueOnce([{ id_canal: canalId }])
      .mockResolvedValueOnce([{ id: String(conversacionId) }])
      .mockResolvedValueOnce(fallback ? [] : [conversacionRow('ia')]);

    const result = await repository.obtenerOCrearConversacion(
      terceroId,
      empresaId,
    );

    expect(result).toMatchObject({
      id: conversacionId,
      cliente_id: terceroId,
      modo: 'ia',
      estado: 'activa',
    });
    if (fallback) {
      expect(result).toMatchObject({
        nombre: 'Cliente de prueba',
        ultimo_mensaje: 'Conversación iniciada',
        ventana_servicio: { activa: false },
      });
    }
    expect(query).toHaveBeenCalledTimes(5);
    expect(query.mock.calls.map(([, parameters]) => parameters)).toEqual([
      [terceroId, empresaId],
      [terceroId, empresaId],
      [empresaId],
      [empresaId, terceroId, canalId],
      [empresaId],
    ]);
    const writes = query.mock.calls.filter(([sql]) =>
      /\b(?:INSERT|UPDATE|DELETE)\b/i.test(sql),
    );
    expect(writes).toHaveLength(1);
    expect(normalizeSql(writes[0][0])).toBe(
      'INSERT INTO public.conversacion (empresa_id, tercero_id, canal_id, estado, modo, fecha_inicio, fecha_ultima_interaccion, created_at, updated_at) ' +
        "VALUES ($1, $2, $3, 'activa', 'ia', NOW(), NOW(), NOW(), NOW()) RETURNING id_conversacion AS id;",
    );
  });

  it.each(modos)(
    'abrir una conversación existente conserva %s sin INSERT ni UPDATE',
    async (modo) => {
      query
        .mockResolvedValueOnce([{ id: String(conversacionId) }])
        .mockResolvedValueOnce([conversacionRow(modo)]);

      const result = await repository.obtenerOCrearConversacion(
        terceroId,
        empresaId,
      );

      expect(result).toMatchObject({ id: conversacionId, modo });
      expect(query).toHaveBeenCalledTimes(2);
      expect(normalizeSql(query.mock.calls[0][0])).toContain(
        'WHERE c.tercero_id = $1 AND c.empresa_id = $2',
      );
      expect(query.mock.calls[0][1]).toEqual([terceroId, empresaId]);
      expect(query.mock.calls[1][1]).toEqual([empresaId]);
      expectSoloLecturas();
    },
  );

  describe.each(modos)('lectura de mensajes con modo %s', (modo) => {
    it.each([false, true])(
      'no cambia modo al leer mensajes (historial vacío: %s)',
      async (vacio) => {
        const row = conversacionRow(modo);
        query
          .mockResolvedValueOnce([{ id: String(conversacionId) }])
          .mockResolvedValueOnce([row])
          .mockResolvedValueOnce(
            vacio
              ? []
              : [
                  {
                    id: '101',
                    direccion: 'inbound',
                    tipo: 'text',
                    contenido: 'Hola',
                    metadata: {},
                    created_at: '2026-10-06T12:00:00Z',
                  },
                ],
          );

        const conversacion = await repository.obtenerOCrearConversacion(
          terceroId,
          empresaId,
        );
        const mensajes = await repository.getMensajesConversacionChat(
          conversacionId,
          empresaId,
        );

        expect(conversacion.modo).toBe(modo);
        expect(row.modo).toBe(modo);
        expect(mensajes).toHaveLength(vacio ? 0 : 1);
        if (!vacio) {
          expect(mensajes[0]).toMatchObject({
            id: 101,
            emisor: 'cliente',
            texto: 'Hola',
          });
        }
        expect(query).toHaveBeenCalledTimes(3);
        expect(query.mock.calls[2][0]).toContain('FROM public.mensaje m');
        expect(query.mock.calls[2][1]).toEqual([conversacionId, empresaId]);
        expectSoloLecturas();
      },
    );
  });

  it.each(modos)(
    'el cambio explícito a %s actualiza solo el ID y empresa indicados',
    async (modo) => {
      query.mockResolvedValueOnce([]);

      const result = await repository.cambiarModoConversacion(
        conversacionId,
        modo,
        empresaId,
      );

      expect(result).toEqual({ ok: true, conversacionId, modo });
      expect(query).toHaveBeenCalledExactlyOnceWith(expect.any(String), [
        modo,
        conversacionId,
        empresaId,
      ]);
      expect(normalizeSql(query.mock.calls[0][0])).toBe(
        'UPDATE public.conversacion SET modo = $1, updated_at = NOW() ' +
          'WHERE id_conversacion = $2 AND empresa_id = $3;',
      );
    },
  );
});
