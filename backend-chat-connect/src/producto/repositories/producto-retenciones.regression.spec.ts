import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductoCreateRepository } from './producto-create.repository.js';
import { ProductoUpdateRepository } from './producto-update.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';
import type { ProductoQueryRepository } from './producto-query.repository.js';
import type { RetencionItemDto } from '../dto/create-producto.dto.js';

const empresaId = 7;
const productoId = 42;
const retenciones: RetencionItemDto[] = [
  { retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: 2.5 },
  { retencion_id: 22, tipo: 'VALOR_FIJO', valor_fijo: 1350.75 },
];
const producto = {
  id_producto: productoId, codigo_interno: 'P-42', nombre: 'Producto',
  costo_base: 600000, costo_impuesto: 714000, precio_base: 800000,
  precio_impuesto: 952000, utilidad_valor: 200000, utilidad_porcentaje: 33.33,
};

function setup() {
  const qr = {
    connect: vi.fn(), startTransaction: vi.fn(), query: vi.fn(),
    commitTransaction: vi.fn(), rollbackTransaction: vi.fn(), release: vi.fn(),
    isTransactionActive: false, isReleased: false,
  };
  qr.startTransaction.mockImplementation(async () => { qr.isTransactionActive = true; });
  qr.commitTransaction.mockImplementation(async () => { qr.isTransactionActive = false; });
  qr.rollbackTransaction.mockImplementation(async () => { qr.isTransactionActive = false; });
  qr.release.mockImplementation(async () => { qr.isReleased = true; });
  // Catálogo aislado: el 99 existe, pero pertenece a otra empresa.
  const catalog = new Map([[21, empresaId], [22, empresaId], [99, 8]]);
  qr.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM public.retencion')) {
      const [id, tenant] = params;
      return catalog.get(Number(id)) === tenant ? [{ id_retencion: id }] : [];
    }
    if (sql.includes('INSERT INTO public.producto (')) return [producto];
    return [];
  });
  const query = vi.fn().mockResolvedValue([producto]);
  const meta = {
    sincronizarConMetaCatalog: vi.fn().mockResolvedValue({ success: true }),
    sincronizarDiferencialMeta: vi.fn(),
  };
  const dataSource = { query, createQueryRunner: vi.fn().mockReturnValue(qr) };
  const queryRepo = { getProductoPorId: vi.fn().mockResolvedValue(producto) };
  return {
    qr, query, meta, dataSource, queryRepo,
    create: new ProductoCreateRepository(
      dataSource as unknown as DataSource,
      meta as unknown as MetaCatalogRepository,
    ),
    update: new ProductoUpdateRepository(
      dataSource as unknown as DataSource,
      meta as unknown as MetaCatalogRepository,
      queryRepo as unknown as ProductoQueryRepository,
    ),
  };
}

const calls = (qr: ReturnType<typeof setup>['qr'], fragment: string) =>
  qr.query.mock.calls.filter(([sql]) => String(sql).includes(fragment));

beforeEach(() => {
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

for (const mode of ['crear', 'actualizar'] as const) {
  describe(`asignación de retenciones al ${mode} producto`, () => {
    const execute = (ctx: ReturnType<typeof setup>, dto: Record<string, unknown>) => mode === 'crear'
      ? ctx.create.crearProducto({ nombre: 'Producto', codigo_interno: 'P-42', ...dto }, empresaId)
      : ctx.update.actualizarProducto(productoId, dto, empresaId);

    it.each([0, 145000, 499999, 500000, 600000])('persiste tarifas con precio %s sin umbral tributario', async (price) => {
      const ctx = setup();
      await execute(ctx, { costo_base: price, precio_base: price, precio_impuesto: price, retenciones });
      expect(calls(ctx.qr, 'INSERT INTO public.producto_retencion').map(([, params]) => params)).toEqual([
        [productoId, 21, 'PORCENTAJE', 2.5, null],
        [productoId, 22, 'VALOR_FIJO', null, 1350.75],
      ]);
      const lookups = calls(ctx.qr, 'FROM public.retencion');
      expect(lookups.map(([, params]) => params)).toEqual([[21, empresaId], [22, empresaId]]);
      for (const [sql] of lookups) expect(sql).toMatch(/id_retencion = \$1 AND empresa_id = \$2/);
      expect(ctx.qr.commitTransaction).toHaveBeenCalledOnce();
      expect(ctx.qr.rollbackTransaction).not.toHaveBeenCalled();
      expect(ctx.qr.release).toHaveBeenCalledOnce();
    });

    it.each([99, 404])('rechaza ID ajeno o inexistente %s y revierte toda la transacción', async (id) => {
      const ctx = setup();
      await expect(execute(ctx, { retenciones: [retenciones[0], { ...retenciones[1], retencion_id: id }] }))
        .rejects.toThrow('La retención no existe en la empresa');
      expect(calls(ctx.qr, 'FROM public.retencion')[1][1]).toEqual([id, empresaId]);
      expect(calls(ctx.qr, 'INSERT INTO public.producto_retencion')).toHaveLength(1);
      expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
      expect(ctx.qr.commitTransaction).not.toHaveBeenCalled();
      expect(ctx.qr.release).toHaveBeenCalledOnce();
      expect(ctx.meta.sincronizarConMetaCatalog).not.toHaveBeenCalled();
      expect(ctx.meta.sincronizarDiferencialMeta).not.toHaveBeenCalled();
    });

    it.each([0, -1, 1.5, NaN, Infinity, 'abc', null, undefined])('rechaza ID inválido %s sin omitirlo silenciosamente', async (id) => {
      const ctx = setup();
      await expect(execute(ctx, { retenciones: [{ ...retenciones[0], retencion_id: id }] }))
        .rejects.toThrow(BadRequestException);
      expect(calls(ctx.qr, 'FROM public.retencion')).toHaveLength(0);
      expect(calls(ctx.qr, 'INSERT INTO public.producto_retencion')).toHaveLength(0);
      expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
      expect(ctx.qr.commitTransaction).not.toHaveBeenCalled();
    });

    it('acepta IDs numéricos enviados como string por el formulario', async () => {
      const ctx = setup();
      await execute(ctx, { retenciones: [{ ...retenciones[0], retencion_id: '21' }] });
      expect(calls(ctx.qr, 'INSERT INTO public.producto_retencion')[0][1]).toEqual([
        productoId, 21, 'PORCENTAJE', 2.5, null,
      ]);
    });
  });
}

describe('semántica de actualización de retenciones', () => {
  it('un cambio de precio sin retenciones no elimina ni reinserta asignaciones', async () => {
    const ctx = setup();
    await ctx.update.actualizarProducto(productoId, { precio_base: 1000, precio_impuesto: 1190, costo_base: 500 }, empresaId);
    expect(calls(ctx.qr, 'public.producto_retencion')).toHaveLength(0);
    expect(calls(ctx.qr, 'FROM public.retencion')).toHaveLength(0);
    expect(ctx.qr.commitTransaction).toHaveBeenCalledOnce();
  });

  it('retenciones vacías elimina asignaciones solo por solicitud explícita', async () => {
    const ctx = setup();
    await ctx.update.actualizarProducto(productoId, { retenciones: [] }, empresaId);
    expect(calls(ctx.qr, 'DELETE FROM public.producto_retencion').map(([, params]) => params)).toEqual([[productoId]]);
    expect(calls(ctx.qr, 'INSERT INTO public.producto_retencion')).toHaveLength(0);
    expect(calls(ctx.qr, 'FROM public.retencion')).toHaveLength(0);
    expect(ctx.qr.commitTransaction).toHaveBeenCalledOnce();
  });

  it('rechaza un producto ajeno antes de abrir una transacción', async () => {
    const ctx = setup();
    ctx.query.mockResolvedValueOnce([]);
    await expect(ctx.update.actualizarProducto(productoId, { retenciones }, empresaId)).rejects.toThrow(NotFoundException);
    expect(ctx.query.mock.calls[0][0]).toMatch(/p.id_producto = \$2 AND p.empresa_id = \$1/);
    expect(ctx.query.mock.calls[0][1]).toEqual([empresaId, productoId]);
    expect(ctx.dataSource.createQueryRunner).not.toHaveBeenCalled();
  });
});
