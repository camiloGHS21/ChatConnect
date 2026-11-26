import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaCatalogRepository } from './meta-catalog.repository.js';
import type { MetaSyncRepository } from './meta-sync.repository.js';

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const TOKEN_ENVS = ['META_PERMANENT_TOKEN', 'META_SYSTEM_TOKEN', 'META_ACCESS_TOKEN'];

describe('MetaCatalogRepository', () => {
  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;
  const sincronizarConMetaCatalog = vi.fn();
  const sincronizarDiferencialMeta = vi.fn();
  const mockMetaSync = {
    sincronizarConMetaCatalog,
    sincronizarDiferencialMeta,
  } as unknown as MetaSyncRepository;
  const fetchMock = vi.fn();
  let repo: MetaCatalogRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    repo = new MetaCatalogRepository(mockDataSource, mockMetaSync);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('getMetaCatalogContext', () => {
    it('obtiene el contexto desde el canal configurado', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'tok');
      vi.stubEnv('META_BUSINESS_ID', 'biz');
      vi.stubEnv('META_API_VERSION', 'v20.0');
      mockQuery.mockResolvedValueOnce([
        { id_canal: 4, phone_number_id: 'PH', waba_id: 'WABA', catalog_id: 'CAT', configuracion: {} },
      ]);

      const ctx = await repo.getMetaCatalogContext(5);

      expect(ctx).toMatchObject({
        metaToken: 'tok',
        businessId: 'biz',
        apiVersion: 'v20.0',
        catalogId: 'CAT',
        phoneId: 'PH',
        wabaId: 'WABA',
      });
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain('FROM public.canal');
      expect(params).toEqual([5]);
    });

    it('usa los valores por defecto cuando no hay canal ni variables', async () => {
      [
        ...TOKEN_ENVS,
        'META_BUSINESS_ID',
        'META_API_VERSION',
        'META_CATALOG_ID',
        'META_PHONE_NUMBER_ID',
        'META_WABA_ID',
      ].forEach((key) => {
        vi.stubEnv(key, '');
      });
      mockQuery.mockResolvedValueOnce([]);

      const ctx = await repo.getMetaCatalogContext();

      expect(ctx.catalogId).toBe('912267985057130');
      expect(ctx.phoneId).toBe('1305340429332213');
      expect(ctx.apiVersion).toBe('v21.0');
      expect(ctx.metaToken).toBeFalsy();
      expect(ctx.wabaId).toBeFalsy();
    });
  });

  describe('activarComercioWhatsApp', () => {
    it('no llama a Meta si faltan phoneId o catalogId', async () => {
      await repo.activarComercioWhatsApp('', 'CAT', 'tok', 'v21.0');
      await repo.activarComercioWhatsApp('PH', '', 'tok', 'v21.0');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('registra el catálogo y activa el carrito cuando hay wabaId', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ success: true }));

      await repo.activarComercioWhatsApp('PH', 'CAT', 'tok', 'v21.0', 'WABA');

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(String(fetchMock.mock.calls[0][0])).toBe(
        'https://graph.facebook.com/v21.0/WABA/product_catalogs',
      );
      expect(String(fetchMock.mock.calls[1][0])).toBe(
        'https://graph.facebook.com/v21.0/PH/whatsapp_commerce_settings',
      );
      expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
        is_cart_enabled: true,
        is_catalog_visible: false,
      });
    });

    it('tolera fallos de red al activar el comercio', async () => {
      fetchMock.mockRejectedValue(new Error('red'));
      await expect(
        repo.activarComercioWhatsApp('PH', 'CAT', 'tok', 'v21.0'),
      ).resolves.toBeUndefined();
    });
  });

  describe('asegurarProductSets', () => {
    it('no hace nada sin catalogId ni nombres', async () => {
      await repo.asegurarProductSets('', 'Cat', 'Sub', 'tok', 'v21.0');
      await repo.asegurarProductSets('CAT', '', '', 'tok', 'v21.0');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('crea los product sets faltantes de categoría y subcategoría', async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ data: [{ id: '1', name: 'Otra' }] }))
        .mockResolvedValue(jsonResponse({ id: 'new' }));

      await repo.asegurarProductSets('CAT', 'Herramientas', 'Manuales', 'tok', 'v21.0');

      const posts = fetchMock.mock.calls.filter(([, options]) => options && options.method === 'POST');
      expect(posts).toHaveLength(2);
      expect(JSON.parse(posts[0][1].body)).toEqual({
        name: 'Herramientas',
        filter: { product_type: { contains: 'Herramientas' } },
      });
      expect(JSON.parse(posts[1][1].body)).toEqual({
        name: 'Herramientas - Manuales',
        filter: { category: { eq: 'Manuales' } },
      });
    });

    it('no recrea los product sets que ya existen', async () => {
      fetchMock.mockResolvedValue(
        jsonResponse({
          data: [
            { id: '1', name: ' herramientas ' },
            { id: '2', name: 'Herramientas - Manuales' },
          ],
        }),
      );

      await repo.asegurarProductSets('CAT', 'Herramientas', 'Manuales', 'tok', 'v21.0');

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('sincronizarLoteConMetaCatalog', () => {
    it('reporta todos como fallidos cuando Meta no está configurada', async () => {
      TOKEN_ENVS.forEach((key) => {
        vi.stubEnv(key, '');
      });
      mockQuery.mockResolvedValueOnce([]);

      const res = await repo.sincronizarLoteConMetaCatalog([1, 2, 3]);

      expect(res).toEqual({ exitosos: 0, fallidos: 3, total: 3 });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sincroniza en lotes concurrentes y activa el comercio al final', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'tok');
      vi.stubEnv('META_BUSINESS_ID', 'biz');
      vi.stubEnv('META_CATALOG_ID', 'CAT');
      vi.stubEnv('META_PHONE_NUMBER_ID', '');
      vi.stubEnv('META_WABA_ID', '');
      mockQuery.mockResolvedValueOnce([]);
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes('whatsapp_commerce_settings')
          ? jsonResponse({ success: true })
          : jsonResponse({ data: [] }),
      );
      sincronizarConMetaCatalog.mockImplementation(async (id: number) => ({ success: id !== 2 }));

      const res = await repo.sincronizarLoteConMetaCatalog([1, 2, 3, 4, 5, 6]);

      expect(res).toEqual({ exitosos: 5, fallidos: 1, total: 6 });
      expect(sincronizarConMetaCatalog).toHaveBeenCalledTimes(6);
      expect(sincronizarConMetaCatalog).toHaveBeenCalledWith(
        1,
        1,
        expect.objectContaining({ skipPostOperations: true }),
      );
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes('whatsapp_commerce_settings')),
      ).toBe(true);
    });
  });

  it('delega la sincronización individual en MetaSyncRepository', async () => {
    const ctx = { skipPostOperations: true };
    sincronizarConMetaCatalog.mockResolvedValue({ success: true });

    const res = await repo.sincronizarConMetaCatalog(11, 2, ctx);

    expect(sincronizarConMetaCatalog).toHaveBeenCalledWith(11, 2, ctx);
    expect(res).toEqual({ success: true });
  });

  it('delega la sincronización diferencial en MetaSyncRepository', async () => {
    sincronizarDiferencialMeta.mockResolvedValue(undefined);

    await repo.sincronizarDiferencialMeta({ id_producto: 1 }, 3);

    expect(sincronizarDiferencialMeta).toHaveBeenCalledWith({ id_producto: 1 }, 3);
  });
});
