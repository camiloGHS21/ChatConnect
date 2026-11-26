import { BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaColeccionRepository } from './meta-coleccion.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';

const okJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('MetaColeccionRepository', () => {
  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;
  const getMetaCatalogContext = vi.fn();
  const mockMetaCatalog = { getMetaCatalogContext } as unknown as MetaCatalogRepository;
  const fetchMock = vi.fn();
  let repo: MetaColeccionRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    getMetaCatalogContext.mockResolvedValue({ metaToken: 'tok', apiVersion: 'v21.0', catalogId: 'CAT' });
    repo = new MetaColeccionRepository(mockDataSource, mockMetaCatalog);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('getColeccionesMeta', () => {
    it('lanza BadRequest si Meta no está configurada', async () => {
      getMetaCatalogContext.mockResolvedValue({ metaToken: null, apiVersion: 'v21.0', catalogId: 'CAT' });
      await expect(repo.getColeccionesMeta(1)).rejects.toThrow(BadRequestException);
    });

    it('lanza InternalServerError cuando Meta responde con error', async () => {
      fetchMock.mockResolvedValue(okJson({ error: { message: 'boom' } }, 400));
      await expect(repo.getColeccionesMeta(1)).rejects.toThrow(InternalServerErrorException);
    });

    it('clasifica y enriquece las colecciones', async () => {
      fetchMock.mockResolvedValue(
        okJson({
          data: [
            { id: '1', name: 'All Products' },
            { id: '2', name: 'Herramientas', filter: '{"product_type":{"contains":"Herramientas"}}' },
            { id: '3', name: 'Herramientas - Manuales' },
            { id: '4', name: 'Personalizada' },
          ],
        }),
      );
      mockQuery.mockResolvedValueOnce([{ id_categoria: 1, nombre: 'Herramientas' }]);

      const res = await repo.getColeccionesMeta(1);

      expect(res.catalog_id).toBe('CAT');
      expect(res.total).toBe(4);
      const byId = Object.fromEntries(res.colecciones.map((c: any) => [c.id, c]));
      expect(byId['1']).toMatchObject({ tipo: 'catalogo_completo', product_count: 0 });
      expect(byId['2']).toMatchObject({
        tipo: 'categoria',
        filter: { product_type: { contains: 'Herramientas' } },
      });
      expect(byId['3'].tipo).toBe('subcategoria');
      expect(byId['4'].tipo).toBe('personalizada');
    });

    it('conserva el filtro original cuando no es JSON válido', async () => {
      fetchMock.mockResolvedValue(okJson({ data: [{ id: '1', name: 'X', filter: 'no-json' }] }));
      mockQuery.mockResolvedValueOnce([]);

      const res = await repo.getColeccionesMeta(1);

      expect(res.colecciones[0].filter).toBe('no-json');
    });
  });

  describe('getProductosDeColeccionMeta', () => {
    it('lanza BadRequest si faltan parámetros', async () => {
      await expect(repo.getProductosDeColeccionMeta('', 1)).rejects.toThrow(BadRequestException);
    });

    it('enriquece los productos con el stock local', async () => {
      fetchMock.mockResolvedValue(
        okJson({
          data: [
            { id: 'p1', retailer_id: 'R1', name: 'Uno', price: '1000', availability: 'in stock' },
            { id: 'p2', retailer_id: 'R2', name: 'Dos' },
          ],
        }),
      );
      mockQuery.mockResolvedValueOnce([{ id_producto: 9, codigo_interno: 'R1', nombre: 'Uno', disponible: 5 }]);

      const res = await repo.getProductosDeColeccionMeta('SET-1', 1);

      expect(res.total).toBe(2);
      expect(res.productos[0]).toMatchObject({ stock_local: 5, id_producto_local: 9 });
      expect(res.productos[1]).toMatchObject({ stock_local: null, id_producto_local: null });
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain('FROM public.producto p');
      expect(params).toEqual([1, 'R1', 'R2']);
    });

    it('no consulta productos locales si Meta no devuelve retailer_id', async () => {
      fetchMock.mockResolvedValue(okJson({ data: [{ id: 'p1', name: 'Sin id' }] }));

      const res = await repo.getProductosDeColeccionMeta('SET-1', 1);

      expect(res.productos[0].stock_local).toBeNull();
      expect(mockQuery).not.toHaveBeenCalled();
    });

    it('lanza InternalServerError cuando Meta responde con error', async () => {
      fetchMock.mockResolvedValue(okJson({ error: { message: 'x' } }, 500));
      await expect(repo.getProductosDeColeccionMeta('SET-1', 1)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('crearColeccionMeta', () => {
    it('lanza BadRequest si falta el nombre', async () => {
      await expect(repo.crearColeccionMeta({ name: '   ' } as any, 1)).rejects.toThrow(BadRequestException);
    });

    it.each([
      ['categoría', { name: 'X', tipo: 'categoria', categoriaNombre: ' Cat ' }, { product_type: { contains: 'Cat' } }],
      ['subcategoría', { name: 'X', tipo: 'subcategoria', subcategoriaNombre: 'Sub' }, { category: { eq: 'Sub' } }],
      ['productos seleccionados', { name: 'X', tipo: 'productos_seleccionados', retailerIds: ['A', 'B'] }, { retailer_id: { is_any: ['A', 'B'] } }],
      ['por defecto', { name: 'X', tipo: 'otro' }, { product_type: { contains: 'X' } }],
    ])('construye el filtro para %s', async (_label, dto, expected) => {
      fetchMock.mockResolvedValue(okJson({ id: 'NEW' }));

      const res = await repo.crearColeccionMeta(dto as any, 1);

      expect(res).toMatchObject({ ok: true, id: 'NEW' });
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).filter).toEqual(expected);
    });

    it('lanza BadRequest cuando Meta no devuelve id', async () => {
      fetchMock.mockResolvedValue(okJson({ error: { message: 'nope' } }, 400));
      await expect(repo.crearColeccionMeta({ name: 'X', tipo: 'categoria' } as any, 1)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('eliminarColeccionMeta', () => {
    it('elimina la colección cuando Meta confirma', async () => {
      fetchMock.mockResolvedValue(okJson({ success: true }));

      const res = await repo.eliminarColeccionMeta('SET-1', 1);

      expect(res).toMatchObject({ ok: true, id: 'SET-1' });
      expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
    });

    it('lanza BadRequest cuando Meta no confirma la eliminación', async () => {
      fetchMock.mockResolvedValue(okJson({ success: false, error: { message: 'no' } }, 400));
      await expect(repo.eliminarColeccionMeta('SET-1', 1)).rejects.toThrow(BadRequestException);
    });
  });

  describe('sincronizarColeccionesMeta', () => {
    it('crea las colecciones de categorías y subcategorías faltantes', async () => {
      mockQuery.mockResolvedValueOnce([
        { categoria: 'Herramientas', subcategoria: 'Manuales' },
        { categoria: 'Herramientas', subcategoria: 'Eléctricas' },
      ]);
      fetchMock.mockImplementation(async (_url: string, options?: any) =>
        options && options.method === 'POST'
          ? okJson({ id: 'new' })
          : okJson({ data: [{ id: '1', name: 'Herramientas' }] }),
      );

      const res = await repo.sincronizarColeccionesMeta(1);

      expect(res).toMatchObject({ ok: true, creadas: 2 });
      const posts = fetchMock.mock.calls.filter(([, options]) => options && options.method === 'POST');
      expect(posts).toHaveLength(2);
      expect(JSON.parse(posts[0][1].body).name).toBe('Herramientas - Manuales');
    });

    it('lanza InternalServerError si falla la consulta de categorías', async () => {
      mockQuery.mockRejectedValue(new Error('db caída'));
      await expect(repo.sincronizarColeccionesMeta(1)).rejects.toThrow(InternalServerErrorException);
    });
  });
});
