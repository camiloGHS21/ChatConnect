import { describe, beforeEach, afterEach, it, expect, vi } from 'vitest';
import { Logger, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { existsSync, readFileSync } from 'fs';
import { ProductoDeleteRepository } from './producto-delete.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';

// El repositorio lee el archivo SQL del seed desde disco: se mockea `fs` para
// que la prueba sea determinista y no dependa de la presencia del archivo.
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return { ...actual, existsSync: vi.fn(), readFileSync: vi.fn() };
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('ProductoDeleteRepository', () => {
  const empresaId = 9;
  const productoId = 15;

  const query = vi.fn<
    (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>
  >();
  const fetchMock = vi.fn<typeof fetch>();
  const sincronizarLote = vi.fn();
  const queryRunnerQuery = vi.fn();
  const queryRunner = {
    connect: vi.fn(), startTransaction: vi.fn(), commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(), release: vi.fn(), query: queryRunnerQuery,
  };
  const createQueryRunner = vi.fn();
  const dataSource = { query, createQueryRunner } as unknown as DataSource;

  let repo: ProductoDeleteRepository;
  // Estado configurable por cada prueba de `eliminarProducto`.
  let productoRow: Record<string, unknown> | null;
  let pedidosCount: number;
  let canalRows: Record<string, unknown>[];

  function installEliminarProductoQuery() {
    query.mockImplementation(async (sql: string): Promise<any[]> => {
      if (/SELECT id_producto, codigo_interno, nombre, fb_product_id/.test(sql)) {
        return productoRow ? [productoRow] : [];
      }
      if (/FROM public\.canal/.test(sql)) return canalRows;
      if (/FROM public\.producto_variante WHERE producto_id/.test(sql)) return [];
      if (/count\(\*\)::int AS count/.test(sql)) return [{ count: pedidosCount }];
      return [];
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.stubEnv('META_PERMANENT_TOKEN', '');
    vi.stubEnv('META_SYSTEM_TOKEN', '');
    vi.stubEnv('META_ACCESS_TOKEN', '');
    vi.stubEnv('META_API_VERSION', 'v21.0');
    vi.stubEnv('META_CATALOG_ID', '');

    createQueryRunner.mockReturnValue(queryRunner);
    productoRow = { id_producto: productoId, codigo_interno: 'FER-001', nombre: 'Martillo', fb_product_id: null };
    pedidosCount = 0;
    canalRows = [];
    installEliminarProductoQuery();

    repo = new ProductoDeleteRepository(dataSource, {
      sincronizarLoteConMetaCatalog: sincronizarLote,
    } as unknown as MetaCatalogRepository);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('eliminarProducto', () => {
    it('lanza NotFoundException cuando el producto no existe', async () => {
      productoRow = null;
      await expect(repo.eliminarProducto(productoId, empresaId)).rejects.toThrow(NotFoundException);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('inactiva el producto en vez de borrarlo cuando tiene pedidos asociados', async () => {
      pedidosCount = 3;

      const res = await repo.eliminarProducto(productoId, empresaId);

      expect(res).toEqual({
        success: true,
        message: 'Producto eliminado correctamente de la base de datos y del catálogo de WhatsApp',
        id: productoId,
        deleted_from_meta: false,
      });
      const update = query.mock.calls.find(([sql]) => /UPDATE public\.producto/.test(sql));
      expect(update?.[0]).toContain("estado_producto = 'inactivo'");
      expect(update?.[1]).toEqual([productoId, empresaId]);
      expect(query.mock.calls.some(([sql]) => /DELETE FROM public\.producto\b/.test(sql))).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('elimina el producto y sus dependencias cuando no tiene pedidos', async () => {
      const res = await repo.eliminarProducto(productoId, empresaId);

      expect(res.success).toBe(true);
      expect(res.deleted_from_meta).toBe(false);
      expect(query.mock.calls.some(([sql]) => /DELETE FROM public\.variante_componente/.test(sql))).toBe(true);
      expect(query.mock.calls.some(([sql]) => /DELETE FROM public\.inventario WHERE producto_id = \$1/.test(sql))).toBe(true);
      const finalDelete = query.mock.calls.find(([sql]) =>
        /DELETE FROM public\.producto WHERE id_producto = \$1/.test(sql),
      );
      expect(finalDelete?.[1]).toEqual([productoId, empresaId]);
      expect(query.mock.calls.some(([sql]) => /UPDATE public\.producto/.test(sql))).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('elimina el producto y sus variantes en Meta cuando hay token', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'token-test');
      productoRow = { id_producto: productoId, codigo_interno: 'FER-001', nombre: 'Martillo', fb_product_id: 'fb-999' };
      canalRows = [{ catalog_id: 'cat-123' }];
      query.mockImplementation(async (sql: string): Promise<any[]> => {
        if (/SELECT id_producto, codigo_interno, nombre, fb_product_id/.test(sql)) return [productoRow];
        if (/FROM public\.canal/.test(sql)) return canalRows;
        if (/FROM public\.producto_variante WHERE producto_id/.test(sql)) return [{ sku: 'FER-001-V1', referencia: null }];
        if (/count\(\*\)::int AS count/.test(sql)) return [{ count: 0 }];
        return [];
      });
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ success: true }))
        .mockResolvedValueOnce(jsonResponse({ data: [{ id: 'item-1', retailer_id: 'FER-001-V1', item_group_id: null }] }))
        .mockResolvedValueOnce(jsonResponse({}));

      const res = await repo.eliminarProducto(productoId, empresaId);

      expect(res.deleted_from_meta).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[0][0]).toBe('https://graph.facebook.com/v21.0/fb-999');
      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'DELETE' });
      expect(fetchMock.mock.calls[1][0]).toBe('https://graph.facebook.com/v21.0/cat-123/products?fields=id,retailer_id,item_group_id');
      expect(fetchMock.mock.calls[2][0]).toBe('https://graph.facebook.com/v21.0/item-1');
    });
  });

  describe('eliminarTodosLosProductos', () => {
    it('elimina los productos de PostgreSQL sin tocar Meta si no hay token', async () => {
      query.mockImplementation(async (sql: string) => {
        if (/FROM public\.canal/.test(sql)) return [{ catalog_id: 'cat-1' }];
        if (/RETURNING id_producto/.test(sql)) return [{ id_producto: 1 }, { id_producto: 2 }];
        return [];
      });

      const res = await repo.eliminarTodosLosProductos(empresaId);

      expect(res).toEqual({
        ok: true, eliminados: 2, meta_eliminados: 0,
        message: 'Se eliminaron 2 productos de la base de datos y 0 del catálogo de WhatsApp.',
      });
      expect(fetchMock).not.toHaveBeenCalled();
      const finalDelete = query.mock.calls.find(([sql]) => /RETURNING id_producto/.test(sql));
      expect(finalDelete?.[0]).toContain('DELETE FROM public.producto WHERE empresa_id = $1');
      expect(finalDelete?.[1]).toEqual([empresaId]);
    });

    it('vacia el catálogo de Meta en lotes de 10 y cuenta los items eliminados', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'token-test');
      vi.stubEnv('META_PHONE_NUMBER_ID', 'phone-test');
      const items = Array.from({ length: 12 }, (_, i) => ({ id: `prod-${i}` }));
      fetchMock.mockImplementation(async (url) => {
        if (String(url).includes('/products?')) return jsonResponse({ data: items });
        if (String(url).includes('/product_groups?')) return jsonResponse({ data: [{ id: 'grp-1' }] });
        return jsonResponse({});
      });
      query.mockImplementation(async (sql: string) => {
        if (/FROM public\.canal/.test(sql)) return [{ catalog_id: 'cat-9' }];
        if (/RETURNING id_producto/.test(sql)) return [{ id_producto: 1 }];
        return [];
      });

      const res = await repo.eliminarTodosLosProductos(empresaId);

      expect(res.eliminados).toBe(1);
      expect(res.meta_eliminados).toBe(12);
      // 2 listados + 12 deletes de items + 1 delete de grupo + 1 settings = 16
      expect(fetchMock).toHaveBeenCalledTimes(16);
      const settingsCall = fetchMock.mock.calls.find(([url]) => String(url).includes('whatsapp_commerce_settings'));
      expect(settingsCall?.[0]).toBe('https://graph.facebook.com/v21.0/phone-test/whatsapp_commerce_settings');
      const body = (settingsCall?.[1] as RequestInit).body as string;
      expect(JSON.parse(body)).toEqual({ is_catalog_visible: false, is_cart_enabled: true });
    });

    it('usa el catálogo de META_CATALOG_ID y reporta cero eliminados cuando no hay productos', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'token-test');
      vi.stubEnv('META_CATALOG_ID', 'cat-env');
      fetchMock.mockImplementation(async (url) => {
        if (String(url).includes('/products?')) return jsonResponse({ data: [] });
        if (String(url).includes('/product_groups?')) return jsonResponse({ data: [] });
        return jsonResponse({});
      });
      query.mockImplementation(async (sql: string) => {
        if (/FROM public\.canal/.test(sql)) return [];
        if (/RETURNING id_producto/.test(sql)) return [];
        return [];
      });

      const res = await repo.eliminarTodosLosProductos();

      expect(res.eliminados).toBe(0);
      expect(res.meta_eliminados).toBe(0);
      const listCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/products?'));
      expect(String(listCall?.[0])).toContain('/cat-env/products');
    });

    it('no llama a Meta si no hay catálogo en el canal ni en el entorno (SEC-03)', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'token-test');
      vi.stubEnv('META_CATALOG_ID', '');
      query.mockImplementation(async () => []);

      const res = await repo.eliminarTodosLosProductos();

      expect(res.meta_eliminados).toBe(0);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('continúa el borrado en PostgreSQL si la comunicación con Meta falla', async () => {
      vi.stubEnv('META_PERMANENT_TOKEN', 'token-test');
      fetchMock.mockRejectedValue(new Error('network down'));
      query.mockImplementation(async (sql: string) => {
        if (/FROM public\.canal/.test(sql)) return [{ catalog_id: 'cat-1' }];
        if (/RETURNING id_producto/.test(sql)) return [{ id_producto: 5 }];
        return [];
      });

      const res = await repo.eliminarTodosLosProductos(empresaId);

      expect(res.ok).toBe(true);
      expect(res.eliminados).toBe(1);
      expect(res.meta_eliminados).toBe(0);
    });
  });

  describe('seedFerreteria', () => {
    it('ejecuta el SQL, sincroniza con Meta y retorna el resumen', async () => {
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readFileSync).mockReturnValue('INSERT INTO public.producto ...;');
      queryRunnerQuery.mockResolvedValue(undefined);
      query.mockResolvedValue([{ id_producto: 1 }, { id_producto: '2' }]);
      sincronizarLote.mockResolvedValue({ exitosos: 2, fallidos: 0, total: 2 });

      const res = await repo.seedFerreteria(empresaId);

      expect(queryRunnerQuery).toHaveBeenCalledWith('INSERT INTO public.producto ...;');
      expect(queryRunner.commitTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.release).toHaveBeenCalledTimes(1);
      expect(sincronizarLote).toHaveBeenCalledWith([1, 2], empresaId);
      expect(res).toEqual({
        ok: true, productos: 2, meta_sincronizados: 2,
        message: expect.stringContaining('2 productos cargados en PostgreSQL'),
      });
    });

    it('toma los IDs del canal de Meta del entorno y no del SQL (SEC-03)', async () => {
      vi.stubEnv('META_PHONE_NUMBER', '+570000000000');
      vi.stubEnv('META_PHONE_NUMBER_ID', 'phone-env');
      vi.stubEnv('META_WABA_ID', '');
      vi.stubEnv('META_CATALOG_ID', 'cat-env');
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readFileSync).mockReturnValue('INSERT INTO public.canal ...;');
      queryRunnerQuery.mockResolvedValue(undefined);
      query.mockResolvedValue([]);
      sincronizarLote.mockResolvedValue({ exitosos: 0, fallidos: 0, total: 0 });

      await repo.seedFerreteria(empresaId);

      const update = queryRunnerQuery.mock.calls.find(([sql]) => /UPDATE public\.canal/.test(sql));
      expect(update?.[1]).toEqual(['+570000000000', 'phone-env', null, 'cat-env']);
    });

    it('hace rollback y lanza InternalServerErrorException si el SQL falla', async () => {
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readFileSync).mockReturnValue('SQL inválido');
      queryRunnerQuery.mockRejectedValue(new Error('syntax error'));

      await expect(repo.seedFerreteria()).rejects.toThrow(InternalServerErrorException);
      expect(queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.commitTransaction).not.toHaveBeenCalled();
      expect(queryRunner.release).toHaveBeenCalledTimes(1);
      expect(sincronizarLote).not.toHaveBeenCalled();
    });

    it('lanza error y hace rollback cuando no encuentra el archivo SQL', async () => {
      vi.mocked(existsSync).mockReturnValue(false);

      await expect(repo.seedFerreteria()).rejects.toThrow(InternalServerErrorException);
      expect(queryRunnerQuery).not.toHaveBeenCalled();
      expect(queryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
      expect(queryRunner.release).toHaveBeenCalledTimes(1);
    });
  });
});
