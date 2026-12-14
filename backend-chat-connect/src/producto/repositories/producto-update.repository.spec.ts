import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductoUpdateRepository } from './producto-update.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';
import type { ProductoQueryRepository } from './producto-query.repository.js';

interface QueryRunnerMock {
  connect: ReturnType<typeof vi.fn>;
  startTransaction: ReturnType<typeof vi.fn>;
  query: ReturnType<typeof vi.fn>;
  commitTransaction: ReturnType<typeof vi.fn>;
  rollbackTransaction: ReturnType<typeof vi.fn>;
  release: ReturnType<typeof vi.fn>;
  isTransactionActive: boolean;
  isReleased: boolean;
}

function crearQueryRunner(): QueryRunnerMock {
  const qr: QueryRunnerMock = {
    connect: vi.fn(),
    startTransaction: vi.fn(),
    query: vi.fn(),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
    release: vi.fn(),
    isTransactionActive: false,
    isReleased: false,
  };
  qr.connect.mockImplementation(async () => undefined);
  qr.startTransaction.mockImplementation(async () => {
    qr.isTransactionActive = true;
  });
  qr.commitTransaction.mockImplementation(async () => {
    qr.isTransactionActive = false;
  });
  qr.rollbackTransaction.mockImplementation(async () => {
    qr.isTransactionActive = false;
  });
  qr.release.mockImplementation(async () => {
    qr.isReleased = true;
  });
  return qr;
}

const oldProd = {
  id_producto: 42,
  codigo_interno: 'P-001',
  nombre: 'Producto Viejo',
  costo_base: '100000',
  costo_impuesto: '119000',
  precio_base: '150000',
  precio_impuesto: '178500',
  utilidad_valor: '50000',
  utilidad_porcentaje: '50',
  maneja_inventario: true,
  categoria_id: 2,
  subcategoria_id: 3,
  marca_id: 4,
  tipo_inventario_id: 1,
  medida_id: 5,
};
const filaMeta = { id_producto: 42, codigo_interno: 'P-001', nombre: 'Producto Viejo', referencia_principal: 'P-001' };

describe('ProductoUpdateRepository', () => {
  const query = vi.fn();
  const createQueryRunner = vi.fn();
  const sincronizarDiferencialMeta = vi.fn();
  const getProductoPorId = vi.fn();
  let qr: QueryRunnerMock;
  let repo: ProductoUpdateRepository;

  const llamadasCon = (fragmento: string) =>
    qr.query.mock.calls.filter((call) => String(call[0]).includes(fragmento));
  const paramsUpdate = () => llamadasCon('UPDATE public.producto')[0][1] as any[];

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', vi.fn());
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    qr = crearQueryRunner();
    createQueryRunner.mockReturnValue(qr);
    qr.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM public.retencion')) {
        return params[1] === 1 && [1, 2].includes(Number(params[0])) ? [{ id_retencion: Number(params[0]) }] : [];
      }
      if (sql.includes('SELECT id_producto_atributo FROM public.producto_atributo')) return [];
      if (sql.includes('FOR UPDATE OF a')) return [{ id: 1, componente: 100 }, { id: 1, componente: 101 }, { id: 2, componente: 7 }];
      if (sql.includes('INSERT INTO public.producto_atributo (')) return [{ id_producto_atributo: 30 }];
      if (sql.includes('INSERT INTO public.producto_variante (')) return [{ id_producto_variante: 55 }];
      return [];
    });
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.producto_variante v')) return [];
      if (sql.includes('AS referencia_principal')) return [filaMeta];
      return [oldProd];
    });
    getProductoPorId.mockResolvedValue({ id_producto: 42 });
    repo = new ProductoUpdateRepository(
      { query, createQueryRunner } as unknown as DataSource,
      { sincronizarDiferencialMeta } as unknown as MetaCatalogRepository,
      { getProductoPorId } as unknown as ProductoQueryRepository,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lanza NotFoundException si el producto no existe', async () => {
    query.mockResolvedValueOnce([]);

    await expect(repo.actualizarProducto(999, {} as any)).rejects.toThrow(NotFoundException);

    expect(createQueryRunner).not.toHaveBeenCalled();
    expect(sincronizarDiferencialMeta).not.toHaveBeenCalled();
  });

  it('usa los precios previos del producto cuando el dto no los envía', async () => {
    await repo.actualizarProducto(42, { nombre: 'Producto Nuevo' } as any);

    const params = paramsUpdate();
    expect(params[3]).toBe('Producto Nuevo');
    expect(params[7]).toBe(100000); // costo_base previo
    expect(params[8]).toBe(119000); // costo_impuesto previo
    expect(params[9]).toBe(150000); // precio_base previo
    expect(params[10]).toBe(178500); // precio_impuesto previo
    expect(params[11]).toBe(50000);
    expect(params[12]).toBe(50);
    expect(params[21]).toBe(42);
    expect(params[22]).toBe(1);
  });

  it('sobrescribe los precios cuando el dto los envía y conserva el resto', async () => {
    await repo.actualizarProducto(42, { costo_base: 200000, precio_base: 300000 } as any);

    const params = paramsUpdate();
    expect(params[7]).toBe(200000);
    expect(params[9]).toBe(300000);
    expect(params[8]).toBe(119000); // costo_impuesto sigue usando el previo
    expect(params[10]).toBe(178500);
  });

  it('convierte maneja_inventario a booleano y respeta categoria vacía como null', async () => {
    await repo.actualizarProducto(42, { maneja_inventario: 0, categoria_id: null } as any);

    const params = paramsUpdate();
    expect(params[0]).toBeNull();
    expect(params[13]).toBe(false);
  });

  it('no toca el inventario al editar, aunque el formulario envíe existencia_inicial', async () => {
    await repo.actualizarProducto(42, { nombre: 'X', existencia_inicial: 10 } as any);

    expect(llamadasCon('public.inventario')).toHaveLength(0);
    expect(qr.commitTransaction).toHaveBeenCalledOnce();
  });

  it('reemplaza los impuestos de compra y venta eliminando los anteriores', async () => {
    await repo.actualizarProducto(42, {
      impuestos_compra: [{ impuesto_id: 1, valor_impuesto: 10 }, { impuesto_id: 0 }],
      impuestos_venta: [{ impuesto_id: 2, valor_impuesto: 19 }],
    } as any);

    expect(llamadasCon('DELETE FROM public.producto_impuesto_compra')[0][1]).toEqual([42]);
    const compra = llamadasCon('INSERT INTO public.producto_impuesto_compra');
    expect(compra).toHaveLength(1);
    expect(compra[0][1]).toEqual([42, 1, 10]);
    expect(llamadasCon('INSERT INTO public.producto_impuesto_venta')[0][1]).toEqual([42, 2, 19]);
  });

  it('reemplaza las retenciones aunque el precio unitario sea menor a 500000', async () => {
    await repo.actualizarProducto(42, {
      retenciones: [{ retencion_id: 1, tipo: 'PORCENTAJE', porcentaje: 5 }],
    } as any);

    expect(llamadasCon('DELETE FROM public.producto_retencion')).toHaveLength(1);
    expect(llamadasCon('INSERT INTO public.producto_retencion').map((call) => call[1]))
      .toEqual([[42, 1, 'PORCENTAJE', 5, null]]);
    expect(llamadasCon('FROM public.retencion')[0][1]).toEqual([1, 1]);
    expect(qr.commitTransaction).toHaveBeenCalledOnce();
  });

  it('inserta retenciones validando el ID dentro de la empresa', async () => {
    await repo.actualizarProducto(42, {
      precio_base: 800000,
      retenciones: [{ retencion_id: 1, tipo: 'PORCENTAJE', porcentaje: 4 }],
    } as any);

    const retenciones = llamadasCon('INSERT INTO public.producto_retencion');
    expect(retenciones).toHaveLength(1);
    expect(retenciones[0][1]).toEqual([42, 1, 'PORCENTAJE', 4, null]);
    const lookup = llamadasCon('FROM public.retencion')[0];
    expect(lookup[0]).toMatch(/id_retencion = \$1 AND empresa_id = \$2/);
    expect(lookup[1]).toEqual([1, 1]);
  });

  it('rechaza retencion_id 0 y revierte el reemplazo de asignaciones', async () => {
    await expect(repo.actualizarProducto(42, {
      retenciones: [{ retencion_id: 0, tipo: 'PORCENTAJE', porcentaje: 4 }],
    } as any)).rejects.toThrow('El ID de retención debe ser un entero positivo');
    expect(llamadasCon('FROM public.retencion')).toHaveLength(0);
    expect(llamadasCon('INSERT INTO public.producto_retencion')).toHaveLength(0);
    expect(qr.rollbackTransaction).toHaveBeenCalledOnce();
    expect(qr.commitTransaction).not.toHaveBeenCalled();
  });

  it('reemplaza las referencias deduplicando sin distinguir mayúsculas', async () => {
    await repo.actualizarProducto(42, {
      referencia: 'ABC-1',
      referencias: [{ referencia: 'abc-1' }, { referencia: 'XYZ-2', descripcion: 'otra' }],
    } as any);

    expect(llamadasCon('DELETE FROM public.producto_referencia')).toHaveLength(1);
    const referencias = llamadasCon('INSERT INTO public.producto_referencia');
    expect(referencias).toHaveLength(2);
    expect(referencias[0][1]).toEqual([42, 'ABC-1', 'Referencia principal', 'activo']);
    expect(referencias[1][1]).toEqual([42, 'XYZ-2', 'otra', 'activo']);
  });

  it('genera el slug a partir del nombre previo cuando no se envía', async () => {
    await repo.actualizarProducto(42, { titulo_seo: 'Mi SEO' } as any);

    const seo = llamadasCon('INSERT INTO public.producto_seo_ia')[0];
    expect(seo[1]).toEqual([42, 'Mi SEO', null, null, 'producto-viejo-42']);
  });

  it('normaliza el slug provisto por el dto', async () => {
    await repo.actualizarProducto(42, { slug: '  Mi Slug/SEO  ' } as any);

    const seo = llamadasCon('INSERT INTO public.producto_seo_ia')[0];
    expect(seo[1][4]).toBe('mi-slug-seo');
    expect(seo[1][1]).toBe('Producto Viejo'); // título cae al nombre previo
  });

  it('rechaza atributos ajenos y evita sobrescribir los datos del producto', async () => {
    await expect(repo.actualizarProducto(42, { atributos_asignados: [{ id_atributo: 99 }] })).rejects.toThrow(/ajeno/);
    expect(qr.rollbackTransaction).toHaveBeenCalled();
    expect(llamadasCon('DELETE FROM public.producto_atributo WHERE')).toHaveLength(0);
  });

  it('impide eliminar atributos con inventario o reservas', async () => {
    qr.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FOR UPDATE OF a')) return [{ id: 1, componente: 100 }];
      if (sql.includes('FOR UPDATE OF i')) return [{}];
      return [];
    });
    await expect(repo.actualizarProducto(42, {
      atributos_asignados: [], atributos_eliminados: [1], variantes: [],
    })).rejects.toThrow(/existencias o reservas/);
    expect(qr.rollbackTransaction).toHaveBeenCalled();
  });

  it('reactiva el vínculo sin borrar los demás atributos del producto', async () => {
    await repo.actualizarProducto(42, {
      atributos_asignados: [{ id_atributo: 1, componentes_seleccionados: [100, 101] }],
    });

    expect(llamadasCon('UPDATE public.producto_atributo SET')[0][1]).toEqual([42, [1]]);
    expect(llamadasCon('DELETE FROM public.producto_atributo WHERE')).toHaveLength(0);
    const [sql, params] = llamadasCon('INSERT INTO public.producto_atributo (')[0];
    expect(sql).toContain('ON CONFLICT (producto_id, atributo_id) DO UPDATE');
    expect(params).toEqual([42, 1, false, 1, 'activo']);
    expect(llamadasCon('DELETE FROM public.producto_atributo_componente')[0][1]).toEqual([30]);
    const componentes = llamadasCon('INSERT INTO public.producto_atributo_componente');
    expect(componentes.map((c) => c[1])).toEqual([[30, 100, 1], [30, 101, 2]]);
  });

  it('desasocia conservando las opciones sin eliminar la definición del atributo', async () => {
    await repo.actualizarProducto(42, {
      atributos_asignados: [], variantes: [],
      atributos_desasociados: [{ id_atributo: 1, obligatorio: true, componentes_seleccionados: [101] }],
    });
    expect(llamadasCon('INSERT INTO public.producto_atributo (')[0][1]).toEqual([42, 1, true, 1, 'inactivo']);
    expect(llamadasCon('INSERT INTO public.producto_atributo_componente')[0][1]).toEqual([30, 101, 1]);
    expect(llamadasCon('UPDATE public.atributo SET')).toHaveLength(0);
    expect(llamadasCon('DELETE FROM public.producto_atributo WHERE')).toHaveLength(0);
  });

  it('rechaza desasociar atributos ajenos o usar opciones desasociadas en variantes', async () => {
    await expect(repo.actualizarProducto(42, {
      atributos_asignados: [], atributos_desasociados: [{ id_atributo: 99 }],
    })).rejects.toThrow(/ajeno/);
    await expect(repo.actualizarProducto(42, {
      atributos_asignados: [], atributos_desasociados: [{ id_atributo: 1, componentes_seleccionados: [101] }],
      variantes: [{ sku: 'SKU-1', componentes: [{ componenteId: 101 }] }],
    })).rejects.toThrow(/variante/);
  });

  it('solo elimina el vínculo indicado expresamente', async () => {
    await repo.actualizarProducto(42, { atributos_asignados: [], atributos_eliminados: [1], variantes: [] });
    expect(llamadasCon('DELETE FROM public.producto_atributo WHERE')[0][1]).toEqual([42, [1]]);
  });

  it('sincroniza las variantes usando el precio del producto cuando no traen uno', async () => {
    await repo.actualizarProducto(42, {
      variantes: [{ sku: 'SKU-1', componentes: [{ componenteId: 7 }] }],
    } as any);

    expect(llamadasCon('INSERT INTO public.producto_variante (')[0][1]).toEqual([42, 'SKU-1', null, null, 178500, 'activo']);
    expect(llamadasCon('INSERT INTO public.variante_componente').map((c) => c[1])).toEqual([[55, 7]]);
  });

  it('no toca las variantes cuando el dto no las envía', async () => {
    await repo.actualizarProducto(42, { nombre: 'X' } as any);

    expect(llamadasCon('producto_variante')).toHaveLength(0);
  });

  it('sincroniza diferencial en Meta y retorna el producto consultado', async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.producto_variante v')) return [{ sku: 'ANTERIOR' }];
      return sql.includes('AS referencia_principal') ? [filaMeta] : [oldProd];
    });

    const res = await repo.actualizarProducto(42, { nombre: 'X' } as any, 2);

    expect(sincronizarDiferencialMeta).toHaveBeenCalledWith(filaMeta, 2, { principal: 'P-001', variantes: ['ANTERIOR'] });
    expect(getProductoPorId).toHaveBeenCalledWith(42, 2);
    expect(res).toEqual({ id_producto: 42 });
  });

  it('no lanza si falla la sincronización diferencial y retorna el producto', async () => {
    query.mockImplementation(async (sql: string) => (sql.includes('AS referencia_principal') ? [filaMeta] : [oldProd]));
    sincronizarDiferencialMeta.mockRejectedValue(new Error('meta caído'));

    await expect(repo.actualizarProducto(42, { nombre: 'X' } as any)).resolves.toEqual({ id_producto: 42 });
  });

  it('hace rollback y lanza BadRequestException si falla el UPDATE', async () => {
    qr.query.mockImplementation(async (sql: string) => {
      if (sql.includes('UPDATE public.producto')) throw new Error('fallo update');
      return [];
    });

    await expect(repo.actualizarProducto(42, { nombre: 'X' } as any)).rejects.toThrow(BadRequestException);
    expect(qr.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(qr.commitTransaction).not.toHaveBeenCalled();
  });
});
