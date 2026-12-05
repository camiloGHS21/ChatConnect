import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaSyncRepository } from './meta-sync.repository.js';
import { ERROR_IMAGEN_NO_PUBLICA } from './imagen-meta.helper.js';

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const TOKEN_ENVS = ['META_PERMANENT_TOKEN', 'META_SYSTEM_TOKEN', 'META_ACCESS_TOKEN'];

const prodRow = () => ({
  id_producto: 7,
  codigo_interno: 'SKU-1',
  nombre: 'Martillo',
  descripcion_corta: 'Un martillo',
  descripcion_larga: null,
  ficha_tecnica: null,
  precio_base: 25000,
  precio_impuesto: 25000,
  fb_product_id: null,
  marca_nombre: 'Acme',
  categoria_nombre: 'Herramientas',
  subcategoria_nombre: 'Manuales',
  disponible: 3,
  referencia_principal: 'REF-1',
});

const buildContext = (overrides: Record<string, unknown> = {}) => ({
  metaToken: 'tok',
  businessId: 'biz',
  apiVersion: 'v21.0',
  catalogId: 'CAT',
  existingByRetailer: new Map<string, string>(),
  existingGroupByRetailer: new Map<string, string>(),
  skipPostOperations: true,
  ...overrides,
});

describe('MetaSyncRepository', () => {
  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;
  const fetchMock = vi.fn();
  let repo: MetaSyncRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    repo = new MetaSyncRepository(mockDataSource);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const installSimpleQueries = (imagen = 'https://img/x.jpg') => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (/FROM public\.producto p/.test(sql)) return [prodRow()];
      if (/FROM public\.producto_imagen/.test(sql)) return [{ id: 4, url: imagen, nombre: 'foto', principal: true, orden: 1 }];
      if (/UPDATE public\.producto_imagen/.test(sql)) return [];
      if (/FROM public\.producto_atributo pa/.test(sql)) return [];
      if (/FROM public\.producto_variante v/.test(sql)) return [];
      if (/SET fb_product_id/.test(sql)) return [];
      if (/meta_sync_status = 'error'/.test(sql)) return [];
      throw new Error(`Consulta inesperada en la prueba: ${sql}`);
    });
  };

  describe('sincronizarConMetaCatalog', () => {
    it('marca el producto como pendiente cuando Meta no está configurada', async () => {
      TOKEN_ENVS.forEach((key) => {
        vi.stubEnv(key, '');
      });
      mockQuery.mockResolvedValueOnce([]);

      const res = (await repo.sincronizarConMetaCatalog(5, 1)) as any;

      expect(res).toEqual({ success: false, reason: 'unconfigured_env' });
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain("meta_sync_status = 'pendiente'");
      expect(params).toEqual([5]);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('retorna not_found cuando el producto no existe', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (/FROM public\.producto p/.test(sql)) return [];
        throw new Error(`Consulta inesperada: ${sql}`);
      });

      const res = (await repo.sincronizarConMetaCatalog(99, 1, buildContext())) as any;

      expect(res).toEqual({ success: false, reason: 'not_found' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sincroniza un producto simple y guarda el fb_product_id', async () => {
      installSimpleQueries();
      fetchMock.mockResolvedValue(jsonResponse({ id: 'FB-1' }));

      const res = (await repo.sincronizarConMetaCatalog(7, 1, buildContext())) as any;

      expect(res).toMatchObject({ success: true, fb_product_id: 'FB-1', catalog_id: 'CAT' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toBe(
        'https://graph.facebook.com/v21.0/CAT/products',
      );
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload).toMatchObject({
        retailer_id: 'REF-1',
        price: 2500000,
        currency: 'COP',
        availability: 'in stock',
        condition: 'new',
        product_type: 'Herramientas',
        category: 'Manuales',
      });
      const update = mockQuery.mock.calls.find(([sql]) => /SET fb_product_id/.test(sql));
      expect(update![1]).toEqual(['FB-1', 7]);
    });

    it('envía a Meta la URL pública de una imagen guardada en la base y la conserva subida', async () => {
      vi.stubEnv('FREEIMAGE_API_KEY', 'clave-de-prueba');
      installSimpleQueries('data:image/png;base64,aGVsbG8=');
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes('freeimage') ? jsonResponse({ image: { url: 'https://cdn/foto.png' } }) : jsonResponse({ id: 'FB-1' }),
      );

      await repo.sincronizarConMetaCatalog(7, 1, buildContext());

      const meta = fetchMock.mock.calls.find(([url]) => String(url).includes('graph.facebook.com'));
      expect(JSON.parse(meta![1].body).image_url).toBe('https://cdn/foto.png');
      const guardada = mockQuery.mock.calls.find(([sql]) => /UPDATE public\.producto_imagen/.test(sql));
      expect(guardada![1]).toEqual(['https://cdn/foto.png', 4]);
    });

    it('no envía nada a Meta ni cambia la imagen si no se puede publicar, y explica el motivo', async () => {
      vi.stubEnv('FREEIMAGE_API_KEY', '');
      installSimpleQueries('data:image/png;base64,aGVsbG8=');

      const res = (await repo.sincronizarConMetaCatalog(7, 1, buildContext())) as any;

      expect(res).toEqual({ success: false, error: ERROR_IMAGEN_NO_PUBLICA });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockQuery.mock.calls.some(([sql]) => /UPDATE public\.producto_imagen/.test(sql))).toBe(false);
      const error = mockQuery.mock.calls.find(([sql]) => /meta_sync_status = 'error'/.test(sql));
      expect(error![1]).toEqual([ERROR_IMAGEN_NO_PUBLICA, 7]);
    });

    it('actualiza el producto existente del catálogo en lugar de crearlo', async () => {
      installSimpleQueries();
      const ctx = buildContext({ existingByRetailer: new Map([['REF-1', 'FB-EXIST']]) });
      fetchMock.mockResolvedValue(jsonResponse({ id: 'FB-EXIST' }));

      await repo.sincronizarConMetaCatalog(7, 1, ctx);

      expect(String(fetchMock.mock.calls[0][0])).toBe(
        'https://graph.facebook.com/v21.0/FB-EXIST',
      );
    });

    it('crea el ProductGroup y publica cada variante', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (/FROM public\.producto p/.test(sql)) return [prodRow()];
        if (/FROM public\.producto_atributo pa/.test(sql)) {
          return [{ attr_nombre: 'Color', attr_codigo: 'color', comp_nombre: 'Rojo' }];
        }
        if (/FROM public\.producto_variante v/.test(sql)) {
          return [
            {
              id_producto_variante: 1,
              sku: 'V1',
              referencia: null,
              precio: 30000,
              estado: 'activo',
              disponible: 2,
              componentes: [{ attr_nombre: 'Color', comp_nombre: 'Rojo' }],
            },
          ];
        }
        if (/FROM public\.producto_imagen/.test(sql)) {
          return [{ id: 1, url: 'https://img/rojo.jpg', nombre: 'rojo', principal: 1, orden: 0 }];
        }
        if (/SET fb_product_id/.test(sql)) return [];
        throw new Error(`Consulta inesperada: ${sql}`);
      });
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes('/product_groups')
          ? jsonResponse({ id: 'GRP-1' })
          : jsonResponse({ id: 'FB-V1' }),
      );

      const res = (await repo.sincronizarConMetaCatalog(7, 1, buildContext())) as any;

      expect(res).toMatchObject({ success: true, fb_product_id: 'FB-V1' });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const groupCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/product_groups'));
      const groupBody = JSON.parse(groupCall![1].body);
      expect(groupBody.retailer_id).toBe('SKU-1');
      expect(groupBody.variants).toEqual([
        { label: 'Color', product_field: 'color', options: ['Rojo'] },
      ]);
      const varCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/CAT/products'));
      expect(JSON.parse(varCall![1].body)).toMatchObject({
        retailer_id: 'V1',
        item_group_id: 'SKU-1',
        color: 'Rojo',
        price: 3000000,
        image_url: 'https://img/rojo.jpg',
        availability: 'in stock',
      });
    });

    it('crea el catálogo en Meta cuando el canal no tiene catalog_id', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (/FROM public\.canal/.test(sql)) {
          return [
            { id_canal: 3, phone_number_id: 'PH', waba_id: 'WABA', catalog_id: null, configuracion: {} },
          ];
        }
        if (/SELECT nombre_comercial FROM public\.empresa/.test(sql)) return [{ nombre_comercial: 'Mi Empresa' }];
        if (/FROM public\.producto p/.test(sql)) return [prodRow()];
        if (/FROM public\.producto_imagen/.test(sql)) return [];
        if (/FROM public\.producto_atributo pa/.test(sql)) return [];
        if (/FROM public\.producto_variante v/.test(sql)) return [];
        if (/UPDATE public\.canal SET catalog_id/.test(sql)) return [];
        if (/SET fb_product_id/.test(sql)) return [];
        throw new Error(`Consulta inesperada: ${sql}`);
      });
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes('owned_product_catalogs')
          ? jsonResponse({ id: 'NEW-CAT' })
          : jsonResponse({ id: 'FB-1' }),
      );

      const res = (await repo.sincronizarConMetaCatalog(7, 1, {
        metaToken: 'tok',
        businessId: 'biz',
        apiVersion: 'v21.0',
      })) as any;

      expect(res).toMatchObject({ success: true, catalog_id: 'NEW-CAT' });
      const canalUpdate = mockQuery.mock.calls.find(([sql]) => /UPDATE public\.canal SET catalog_id/.test(sql));
      expect(canalUpdate![1]).toEqual(['NEW-CAT', 3]);
      const catCall = fetchMock.mock.calls.find(([url]) => String(url).includes('owned_product_catalogs'));
      expect(JSON.parse(catCall![1].body)).toEqual({ name: 'Catálogo - Mi Empresa' });
    });

    it('captura errores y marca el producto con estado de error', async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (/FROM public\.producto p/.test(sql)) return [prodRow()];
        if (/FROM public\.producto_imagen/.test(sql)) return [];
        if (/FROM public\.producto_atributo pa/.test(sql)) return [];
        if (/FROM public\.producto_variante v/.test(sql)) return [];
        if (/meta_sync_status = 'error'/.test(sql)) return [];
        throw new Error(`Consulta inesperada: ${sql}`);
      });
      fetchMock.mockRejectedValue(new Error('meta caído'));

      const res = (await repo.sincronizarConMetaCatalog(7, 1, buildContext())) as any;

      expect(res).toEqual({ success: false, error: 'meta caído' });
      const errUpdate = mockQuery.mock.calls.find(([sql]) => /meta_sync_status = 'error'/.test(sql));
      expect(errUpdate![1]).toEqual(['meta caído', 7]);
    });
  });

  describe('sincronizarDiferencialMeta', () => {
    it('no hace nada si falta token o catálogo', async () => {
      TOKEN_ENVS.forEach((key) => {
        vi.stubEnv(key, '');
      });
      mockQuery.mockResolvedValueOnce([{ catalog_id: null }]);

      await repo.sincronizarDiferencialMeta({ id_producto: 1 }, 1);

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('actualiza el producto existente en Meta', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'tok');
      vi.stubEnv('META_API_VERSION', 'v21.0');
      mockQuery.mockResolvedValue([]).mockResolvedValueOnce([{ catalog_id: 'CAT' }]);
      fetchMock.mockImplementation(async (_url: string, options?: any) =>
        options && options.method === 'POST'
          ? jsonResponse({ success: true })
          : jsonResponse({ data: [{ id: 'FB-9', retailer_id: 'REF-1' }] }),
      );

      await repo.sincronizarDiferencialMeta(
        { id_producto: 1, referencia_principal: 'REF-1', nombre: 'Martillo', precio_impuesto: 25000, disponible: 1 },
        1,
      );

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [updateUrl, updateOptions] = fetchMock.mock.calls[1];
      expect(String(updateUrl)).toBe('https://graph.facebook.com/v21.0/FB-9');
      expect(JSON.parse(updateOptions.body)).toEqual({
        name: 'Martillo',
        price: 2500000,
        currency: 'COP',
        availability: 'in stock',
      });
    });

    it('no actualiza si el producto no existe en Meta', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'tok');
      mockQuery.mockResolvedValue([]).mockResolvedValueOnce([{ catalog_id: 'CAT' }]);
      fetchMock.mockResolvedValue(jsonResponse({ data: [{ id: 'X', retailer_id: 'OTRO' }] }));

      await repo.sincronizarDiferencialMeta({ id_producto: 1, referencia_principal: 'REF-1' }, 1);

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('advierte pero no propaga errores', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'tok');
      mockQuery.mockRejectedValue(new Error('db'));

      await expect(repo.sincronizarDiferencialMeta({ id_producto: 1 }, 1)).resolves.toBeUndefined();
    });
  });
});
