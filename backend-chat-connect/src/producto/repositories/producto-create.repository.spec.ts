import { BadRequestException, Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductoCreateRepository } from './producto-create.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';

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

const filaProducto = { id_producto: 42, codigo_interno: 'P-001', nombre: 'Martillo' };

const llamadasCon = (qr: QueryRunnerMock, fragmento: string) =>
  qr.query.mock.calls.filter((call) => String(call[0]).includes(fragmento));

describe('ProductoCreateRepository', () => {
  const createQueryRunner = vi.fn();
  const sincronizarConMetaCatalog = vi.fn();
  let qr: QueryRunnerMock;
  let repo: ProductoCreateRepository;

  const rutaBase = async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM public.retencion')) {
      return params[1] === 1 && [1, 2].includes(Number(params[0])) ? [{ id_retencion: Number(params[0]) }] : [];
    }
    if (sql.includes('generar_codigo_producto')) return [{ codigo: 'P-001' }];
    if (sql.includes('FROM public.medida')) return [{ id_medida: 3 }];
    if (sql.includes('INSERT INTO public.producto (')) return [filaProducto];
    if (sql.includes('INSERT INTO public.inventario')) return [];
    return [];
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', vi.fn());
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    qr = crearQueryRunner();
    createQueryRunner.mockReturnValue(qr);
    qr.query.mockImplementation(rutaBase);
    sincronizarConMetaCatalog.mockResolvedValue({ success: true, fb_product_id: 'FB-9' });
    repo = new ProductoCreateRepository(
      { createQueryRunner } as unknown as DataSource,
      { sincronizarConMetaCatalog } as unknown as MetaCatalogRepository,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rechaza con BadRequestException si el nombre está vacío o ausente', async () => {
    await expect(repo.crearProducto({ nombre: '   ' } as any)).rejects.toThrow(BadRequestException);
    await expect(repo.crearProducto({} as any)).rejects.toThrow(BadRequestException);
    expect(createQueryRunner).not.toHaveBeenCalled();
  });

  it('rechaza un código interno ya registrado y hace rollback', async () => {
    qr.query.mockImplementation(async (sql: string) => {
      if (sql.includes('codigo_interno = $2')) return [{ id_producto: 5 }];
      return [];
    });

    await expect(repo.crearProducto({ nombre: 'Martillo', codigo_interno: 'P-1' } as any))
      .rejects.toThrow(/ya se encuentra registrado/);

    expect(qr.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(qr.commitTransaction).not.toHaveBeenCalled();
  });

  it('genera el código interno, inserta producto e inventario y sincroniza Meta', async () => {
    const res = await repo.crearProducto({ nombre: 'Martillo' } as any);

    expect(res.success).toBe(true);
    expect(res.producto.id).toBe(42);
    expect(res.producto.codigo_interno).toBe('P-001');
    expect(res.producto.fb_product_id).toBe('FB-9');
    expect(res.producto.meta_sync_status).toBe('sincronizado');

    const generacion = llamadasCon(qr, 'generar_codigo_producto')[0];
    expect(generacion[1]).toEqual([1]);
    const inventario = llamadasCon(qr, 'INSERT INTO public.inventario')[0];
    expect(inventario[1]).toEqual([1, 42, 0]);

    expect(qr.commitTransaction).toHaveBeenCalledTimes(1);
    expect(qr.release).toHaveBeenCalledTimes(1);
    expect(sincronizarConMetaCatalog).toHaveBeenCalledWith(42, 1);
  });

  it('calcula costo/precio con impuesto, utilidad y estados por defecto', async () => {
    await repo.crearProducto({ nombre: 'Taladro', costo_base: 150000, precio_base: 200000 } as any);

    const params = llamadasCon(qr, 'INSERT INTO public.producto (')[0][1] as any[];
    expect(params[9]).toBe(150000); // costo_base
    expect(params[10]).toBe(150000); // costo_impuesto cae al costo_base
    expect(params[11]).toBe(200000); // precio_base
    expect(params[12]).toBe(200000); // precio_impuesto cae al precio_base
    expect(params[13]).toBe(50000); // utilidad_valor = precio - costo
    expect(params[14]).toBeCloseTo(33.3333, 3); // utilidad_porcentaje
    expect(params[15]).toBe(true); // maneja_inventario por defecto
    expect(params[17]).toBe(0); // stock_minimo
    expect(params[18]).toBe(0); // stock_maximo
    expect(params[21]).toBe('activo');
    expect(params[22]).toBe('publicado');
  });

  it('inserta retenciones del catálogo de la empresa y respeta el tipo', async () => {
    await repo.crearProducto({
      nombre: 'Motor',
      costo_base: 400000,
      precio_base: 600000,
      retenciones: [
        { retencion_id: 1, tipo: 'PORCENTAJE', porcentaje: 4 },
        { retencion_id: 2, tipo: 'VALOR_FIJO', valor_fijo: 5000 },

      ],
    } as any);

    const retenciones = llamadasCon(qr, 'INSERT INTO public.producto_retencion');
    expect(retenciones).toHaveLength(2);
    expect(retenciones[0][1]).toEqual([42, 1, 'PORCENTAJE', 4, null]);
    expect(retenciones[1][1]).toEqual([42, 2, 'VALOR_FIJO', null, 5000]);
    const lookups = llamadasCon(qr, 'FROM public.retencion');
    expect(lookups.map((call) => call[1])).toEqual([[1, 1], [2, 1]]);
    expect(lookups.every((call) => /id_retencion = \$1 AND empresa_id = \$2/.test(call[0]))).toBe(true);
  });

  it('persiste las retenciones aunque el precio unitario sea menor a 500000', async () => {
    await repo.crearProducto({
      nombre: 'Clavo',
      precio_base: 1000,
      retenciones: [{ retencion_id: 1, tipo: 'PORCENTAJE', porcentaje: 5 }],
    } as any);

    expect(llamadasCon(qr, 'INSERT INTO public.producto_retencion').map((call) => call[1]))
      .toEqual([[42, 1, 'PORCENTAJE', 5, null]]);
    expect(qr.commitTransaction).toHaveBeenCalledOnce();
  });

  it('rechaza retencion_id 0 y revierte la creación sin omitirlo silenciosamente', async () => {
    await expect(repo.crearProducto({
      nombre: 'Producto', retenciones: [{ retencion_id: 0, tipo: 'PORCENTAJE', porcentaje: 4 }],
    } as any)).rejects.toThrow('El ID de retención debe ser un entero positivo');
    expect(llamadasCon(qr, 'FROM public.retencion')).toHaveLength(0);
    expect(llamadasCon(qr, 'INSERT INTO public.producto_retencion')).toHaveLength(0);
    expect(qr.rollbackTransaction).toHaveBeenCalledOnce();
    expect(qr.commitTransaction).not.toHaveBeenCalled();
  });

  it('deduplica referencias sin distinguir mayúsculas y agrega la principal', async () => {
    await repo.crearProducto({
      nombre: 'Producto',
      referencia: 'ABC-1',
      referencias: [{ referencia: 'abc-1' }, { referencia: 'XYZ-2', descripcion: 'otra' }, { referencia: '   ' }],
    } as any);

    const referencias = llamadasCon(qr, 'INSERT INTO public.producto_referencia');
    expect(referencias).toHaveLength(2);
    expect(referencias[0][1]).toEqual([42, 'ABC-1', 'Referencia principal', 'activo']);
    expect(referencias[1][1]).toEqual([42, 'XYZ-2', 'otra', 'activo']);
  });

  it('inserta imágenes resolviendo la URL pública y aplicando orden/principal por defecto', async () => {
    await repo.crearProducto({
      nombre: 'Producto',
      imagenes: [
        { url: 'https://cdn.foo.com/a.png' },
        { url: 'https://cdn.foo.com/b.png', nombre: 'B', orden: 5, principal: false },
      ],
    } as any);

    const imagenes = llamadasCon(qr, 'INSERT INTO public.producto_imagen');
    expect(imagenes).toHaveLength(2);
    expect(imagenes[0][1]).toEqual([42, 'https://cdn.foo.com/a.png', 'Imagen 1', 1, true]);
    expect(imagenes[1][1]).toEqual([42, 'https://cdn.foo.com/b.png', 'B', 5, false]);
  });

  it('traslada al nuevo producto los atributos de ese borrador y empresa', async () => {
    const borrador_id = '71e8a3ec-e08d-4e00-9b84-2bf8489aa7ac';
    await repo.crearProducto({ nombre: 'Taladro', borrador_id }, 8);
    const cambios = llamadasCon(qr, 'UPDATE public.atributo SET producto_id');
    expect(cambios[0][1]).toEqual([42, 8, borrador_id]);
    expect(qr.commitTransaction).toHaveBeenCalled();
  });

  it('inserta variantes con componentes explícitos y evita el fallback', async () => {
    qr.query.mockImplementation(async (sql: string) => {
      if (sql.includes('INSERT INTO public.producto (')) return [filaProducto];
      if (sql.includes('FOR UPDATE OF a')) return [{ id: 1, componente: 7 }, { id: 2, componente: 8 }];
      if (sql.includes('INSERT INTO public.producto_variante')) return [{ id_producto_variante: 55 }];
      return [];
    });

    await repo.crearProducto({
      nombre: 'Producto',
      variantes: [{ sku: 'SKU-NEGRO', componentes: [{ componenteId: 7 }, { id_atributo_componente: 8 }, { comp_id: 'zzz' }] }],
    } as any);

    const variante = llamadasCon(qr, 'INSERT INTO public.producto_variante')[0];
    expect(variante[1]).toEqual([42, 'SKU-NEGRO', null, null, 0, 'activo']);

    const componentes = llamadasCon(qr, 'INSERT INTO public.variante_componente');
    expect(componentes.map((c) => c[1])).toEqual([[55, 7], [55, 8]]);
    expect(llamadasCon(qr, 'SELECT pac.atributo_componente_id, ac.nombre')).toHaveLength(0);
  });

  it('hace matching de componentes por nombre o código cuando la variante no los trae', async () => {
    qr.query.mockImplementation(async (sql: string) => {
      if (sql.includes('INSERT INTO public.producto (')) return [filaProducto];
      if (sql.includes('FOR UPDATE OF a')) return [{ id: 1, componente: 7 }, { id: 2, componente: 8 }];
      if (sql.includes('INSERT INTO public.producto_variante')) return [{ id_producto_variante: 55 }];
      if (sql.includes('FROM public.producto_atributo_componente pac')) {
        return [
          { atributo_componente_id: 3, nombre: 'Rojo', codigo: 'ROJO' },
          { atributo_componente_id: 4, nombre: '20V', codigo: '20V' },
          { atributo_componente_id: 5, nombre: 'Verde', codigo: 'VER' },
        ];
      }
      return [];
    });

    await repo.crearProducto({
      nombre: 'Producto',
      variantes: [{ sku: 'SKU-ROJO-20V', combinacion: 'rojo 20v' }],
    } as any);

    const componentes = llamadasCon(qr, 'INSERT INTO public.variante_componente');
    expect(componentes.map((c) => c[1][1])).toEqual([3, 4]);
  });

  it('marca meta_sync_status en error sin lanzar cuando falla la sincronización', async () => {
    sincronizarConMetaCatalog.mockRejectedValue(new Error('Meta caído'));

    const res = await repo.crearProducto({ nombre: 'Martillo' } as any);

    expect(res.success).toBe(true);
    expect(res.producto.fb_product_id).toBeNull();
    expect(res.producto.meta_sync_status).toBe('error');
  });

  it('hace rollback y lanza BadRequestException si falla un INSERT', async () => {
    qr.query.mockImplementation(async (sql: string) => {
      if (sql.includes('generar_codigo_producto')) return [{ codigo: 'P-001' }];
      if (sql.includes('FROM public.medida')) return [{ id_medida: 3 }];
      if (sql.includes('INSERT INTO public.producto (')) throw new Error('boom');
      return [];
    });

    await expect(repo.crearProducto({ nombre: 'Martillo' } as any)).rejects.toThrow('boom');
    expect(qr.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(qr.commitTransaction).not.toHaveBeenCalled();
  });
});
