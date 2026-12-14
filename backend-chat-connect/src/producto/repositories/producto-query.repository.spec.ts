import { describe, beforeEach, afterEach, it, expect, vi } from 'vitest';
import { Logger, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { ProductoQueryRepository } from './producto-query.repository.js';

/**
 * Detecta cada sub-consulta de `getProductoPorId` por una cadena única de su
 * SQL, para enrutar la respuesta del mock a la tabla correspondiente.
 */
const tablas: Array<[RegExp, string]> = [
  [/AS categoria_nombre/, 'producto'],
  [/producto_impuesto_compra pic/, 'impuestosCompra'],
  [/producto_impuesto_venta piv/, 'impuestosVenta'],
  [/producto_lista_precio plp/, 'listasPrecios'],
  [/producto_retencion pr/, 'retenciones'],
  [/id_producto_referencia AS id/, 'referencias'],
  [/id_producto_codigo_barras AS id/, 'codigosBarras'],
  [/producto_proveedor pp/, 'proveedores'],
  [/producto_seo_ia/, 'seoIa'],
  [/id_producto_imagen AS id/, 'imagenes'],
  [/producto_atributo pa/, 'atributosAsignados'],
  [/producto_variante pv/, 'variantes'],
];

describe('ProductoQueryRepository', () => {
  let repo: ProductoQueryRepository;
  const mockQuery = vi.fn<
    (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>
  >();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;

  /** Instala las respuestas por tabla usadas por `getProductoPorId`. */
  function setupDetalle(data: Record<string, Record<string, unknown>[]> = {}) {
    const porTabla: Record<string, Record<string, unknown>[]> = {
      producto: [], impuestosCompra: [], impuestosVenta: [], listasPrecios: [],
      retenciones: [], referencias: [], codigosBarras: [], proveedores: [],
      seoIa: [], imagenes: [], atributosAsignados: [], variantes: [],
      ...data,
    };
    mockQuery.mockImplementation(async (sql: string) => {
      const match = tablas.find(([re]) => re.test(sql));
      if (!match) throw new Error(`Consulta inesperada en la prueba: ${sql}`);
      return porTabla[match[1]];
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    repo = new ProductoQueryRepository(mockDataSource);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getSiguienteCodigo', () => {
    it('retorna el código de la secuencia activa de productos', async () => {
      mockQuery.mockResolvedValueOnce([{ codigo: 'PRD-0042' }]);

      const res = await repo.getSiguienteCodigo(5);

      expect(res).toEqual({ codigo: 'PRD-0042' });
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain("UPPER(modulo) IN ('PRODUCTO','PRODUCTOS')");
      expect(params).toEqual([5]);
    });

    it('retorna PRD-0001 cuando no hay secuencia configurada', async () => {
      mockQuery.mockResolvedValueOnce([]);
      await expect(repo.getSiguienteCodigo()).resolves.toEqual({ codigo: 'PRD-0001' });
    });

    it('retorna PRD-0001 y registra el error si la consulta falla', async () => {
      mockQuery.mockRejectedValueOnce(new Error('boom'));

      await expect(repo.getSiguienteCodigo(1)).resolves.toEqual({ codigo: 'PRD-0001' });
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('Error al consultar secuencia: boom'),
      );
    });
  });

  describe('getProductos', () => {
    it('retorna las filas del catálogo tal cual las entrega la consulta', async () => {
      const filas = [{ id: 1, sku: 'FER-001', nombre: 'Martillo', disponible: 3 }];
      mockQuery.mockResolvedValueOnce(filas);

      const res = await repo.getProductos(9);

      expect(res).toBe(filas);
      const [sql, params] = mockQuery.mock.calls[0];
      expect(sql).toContain('FROM public.producto p');
      expect(sql).toContain(
        'GREATEST(0, COALESCE(inv.existencia, 0) - COALESCE(inv.reservado, 0)) AS disponible',
      );
      expect(params).toEqual([9]);
    });

    it('lanza InternalServerErrorException si la consulta falla', async () => {
      mockQuery.mockRejectedValueOnce(new Error('db down'));
      await expect(repo.getProductos(1)).rejects.toThrow(InternalServerErrorException);
    });
  });

  describe('getProductoPorId', () => {
    it('lanza NotFoundException si el producto no existe', async () => {
      mockQuery.mockResolvedValueOnce([]);

      await expect(repo.getProductoPorId(999, 9)).rejects.toThrow(NotFoundException);
      expect(mockQuery).toHaveBeenCalledTimes(1);
    });

    it('separa las opciones desasociadas de las que se usan en el producto', async () => {
      setupDetalle({
        producto: [{ id_producto: '15', nombre: 'Martillo' }],
        atributosAsignados: [{
          id_atributo: '2', estado_asociacion: 'inactivo', nombre: 'Color',
          obligatorio: true, componentes_seleccionados: ['10', '11'],
        }],
      });
      const detalle = await repo.getProductoPorId(15, 9);
      expect(detalle.atributos_asignados).toEqual([]);
      expect(detalle.atributos_desasociados).toMatchObject([{
        id_atributo: 2, nombre: 'Color', obligatorio: true, componentes_seleccionados: [10, 11],
      }]);
    });

    it('mapea el detalle del producto y todas sus relaciones', async () => {
      setupDetalle({
        producto: [{
          id_producto: '15', codigo_interno: 'FER-001', nombre: 'Martillo de acero',
          categoria_id: 3, categoria_nombre: 'Herramientas',
          subcategoria_id: null, subcategoria_nombre: null, marca_id: 0, marca_nombre: null,
          descripcion_corta: null, estado_producto: null, estado_publicacion: null,
          costo_base: '1000', costo_impuesto: '1190', precio_base: '2000', precio_impuesto: '2380',
          utilidad_valor: '1190', utilidad_porcentaje: '100', maneja_inventario: 1,
          tipo_inventario_id: null, medida_id: '2', presentacion: null,
          stock_minimo: '3', stock_maximo: null, disponible: '5', existencia_actual: '8',
          referencia_principal: null, fb_product_id: 'fb-123', meta_sync_status: 'sincronizado',
          meta_sync_error: null, meta_synced_at: '2026-10-01T00:00:00Z',
        }],
        impuestosCompra: [{ impuesto_id: '1', codigo: 'IVA19', nombre: 'IVA 19%', porcentaje: '19', valor_fijo: null, tipo_calculo: 'PORCENTAJE', valor_impuesto: '380' }],
        listasPrecios: [{ lista_precio_id: 5, nombre_lista: 'General', precio_base: '2000', utilidad_porcentaje: '50', utilidad_valor: '1000', precio_venta: '3000', estado: 'activo' }],
        referencias: [{ id: '7', referencia: 'REF-7', descripcion: null, estado: null }],
        codigosBarras: [{ id: '9', codigo_barras: '770123', descripcion: null, principal: 1, estado: null }],
        proveedores: [{ proveedor_id: 11, nombre_proveedor: 'Proveedor SAS', referencia_proveedor: null, principal: 0 }],
        seoIa: [{ titulo_seo: 'Titulo', slug: 'slug', descripcion_seo: 'desc', palabras_clave: 'kw', indexable: 0 }],
        imagenes: [{ id: '1', url: 'http://img/1.png', nombre: null, orden: null, principal: 1 }],
        atributosAsignados: [{ id_producto_atributo: 4, id_atributo: '2', nombre: 'Color', codigo: 'COL', obligatorio: 1, orden: '2', componentes_seleccionados: ['10', '11'] }],
        variantes: [{ id: '3', sku: 'VAR-3', codigo_barras: null, referencia: null, precio: '2500', estado: null, componentes: [{ atributoNombre: 'Color', nombre: 'Rojo' }] }],
      });

      const detalle = await repo.getProductoPorId(15, 9);

      // Conversiones de identificadores y defaults de la fila principal.
      expect(detalle.id).toBe(15);
      expect(detalle.categoria_id).toBe('3');
      expect(detalle.subcategoria_id).toBe('');
      expect(detalle.marca_id).toBe('');
      expect(detalle.estado_producto).toBe('activo');
      expect(detalle.estado_publicacion).toBe('publicado');
      expect(detalle.referencia).toBe('FER-001');
      expect(detalle.utilidad_bruta).toBe(1190);
      expect(detalle.existencia_inicial).toBe(8);
      expect(detalle.stock_maximo).toBe(0);
      expect(detalle.maneja_inventario).toBe(true);

      // Relaciones mapeadas.
      expect(detalle.impuestos_compra).toEqual([{
        id: 1, impuesto_id: 1, codigo: 'IVA19', nombre: 'IVA 19%', tipo_calculo: 'PORCENTAJE',
        porcentaje: 19, valor_fijo: 0, valor_impuesto: 380,
      }]);
      expect(detalle.listas_precios[0]).toMatchObject({ id: 5, lista_precio_id: '5', precio_venta: 3000 });
      expect(detalle.referencias[0]).toEqual({ id: 7, referencia: 'REF-7', descripcion: '', estado: 'activo' });
      expect(detalle.codigos_barras[0]).toMatchObject({ principal: true, tipo: 'EAN-13 Comercial', estado: 'activo' });
      expect(detalle.proveedores[0]).toEqual({
        id: 11, proveedor_id: '11', nombre_proveedor: 'Proveedor SAS',
        referencia_proveedor: '', principal: false,
      });
      expect(detalle.indexable).toBe(false);
      expect(detalle.imagenes[0]).toMatchObject({ id: 1, principal: true, orden: 1, nombre: '' });
      expect(detalle.atributos_asignados[0]).toEqual({
        id_atributo: 2, nombre: 'Color', codigo: 'COL', obligatorio: true, orden: 2,
        componentes_seleccionados: [10, 11],
      });
      expect(detalle.variantes[0]).toMatchObject({
        id: 3, combinacion: 'Color: Rojo', precio: 2500, stock: 5, estado: 'activo',
      });

      // La fila principal usa [empresaId, productoId] y cada relación usa [productoId].
      expect(mockQuery.mock.calls[0][1]).toEqual([9, 15]);
      const subConsultas = mockQuery.mock.calls.slice(1);
      expect(subConsultas).toHaveLength(11);
      expect(subConsultas.every(([, params]) => params?.[0] === 15)).toBe(true);
    });

    it('aplica valores por defecto cuando faltan seo y relaciones opcionales', async () => {
      setupDetalle({
        producto: [{
          id_producto: '1', codigo_interno: null, nombre: null, categoria_id: null,
          categoria_nombre: null, subcategoria_id: null, subcategoria_nombre: null,
          marca_id: null, marca_nombre: null, costo_base: null, costo_impuesto: null,
          precio_base: null, precio_impuesto: null, utilidad_valor: null, utilidad_porcentaje: null,
          maneja_inventario: null, tipo_inventario_id: null, medida_id: null, stock_minimo: null,
          stock_maximo: null, disponible: null, existencia_actual: null, referencia_principal: null,
        }],
      });

      const detalle = await repo.getProductoPorId(1);

      expect(detalle.categoria).toBe('');
      expect(detalle.precio_base).toBe(0);
      expect(detalle.precio_impuesto).toBe(0);
      expect(detalle.utilidad_bruta).toBe(0);
      expect(detalle.titulo_seo).toBe('');
      expect(detalle.indexable).toBe(true);
      expect(detalle.impuestos_venta).toEqual([]);
      expect(detalle.imagenes).toEqual([]);
      expect(detalle.variantes).toEqual([]);
    });
  });
});
