import { BadRequestException, Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RetencionItemDto } from '../dto/create-producto.dto.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';
import type { ProductoQueryRepository } from './producto-query.repository.js';
import { ProductoCreateRepository } from './producto-create.repository.js';
import { ProductoUpdateRepository } from './producto-update.repository.js';

const empresaId = 7;
const productoId = 42;
const producto = {
  id_producto: productoId, codigo_interno: 'P-42', nombre: 'Producto',
  costo_base: 500, costo_impuesto: 500, precio_base: 1000, precio_impuesto: 1000,
  utilidad_valor: 500, utilidad_porcentaje: 100,
};
const oficial = {
  id_retencion: 21, empresa_id: empresaId, codigo: 'RIVA_GENERAL_BIENES',
  estado: 'activo', seleccionable: true, porcentaje: '15.0000', base_calculo: 'IVA',
};
const entrada: RetencionItemDto = { retencion_id: 21, tipo: 'PORCENTAJE', porcentaje: 99 };

function setup(fila: Record<string, unknown> = oficial, existentes: number[] = []) {
  let idsPrevios = existentes.map(retencion_id => ({ retencion_id: String(retencion_id) }));
  const qr = {
    connect: vi.fn(), startTransaction: vi.fn(), query: vi.fn(),
    commitTransaction: vi.fn(), rollbackTransaction: vi.fn(), release: vi.fn(),
    isTransactionActive: false, isReleased: false,
  };
  qr.startTransaction.mockImplementation(async () => { qr.isTransactionActive = true; });
  qr.commitTransaction.mockImplementation(async () => { qr.isTransactionActive = false; });
  qr.rollbackTransaction.mockImplementation(async () => { qr.isTransactionActive = false; });
  qr.release.mockImplementation(async () => { qr.isReleased = true; });
  qr.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FROM public.retencion')) {
      return Number(params[0]) === fila.id_retencion && params[1] === fila.empresa_id ? [fila] : [];
    }
    if (sql.includes('SELECT pr.retencion_id FROM public.producto_retencion')) {
      return params[0] === productoId && params[1] === empresaId ? idsPrevios : [];
    }
    if (sql.includes('DELETE FROM public.producto_retencion')) idsPrevios = [];
    if (sql.includes('INSERT INTO public.producto (')) return [producto];
    return [];
  });
  const meta = { sincronizarConMetaCatalog: vi.fn(), sincronizarDiferencialMeta: vi.fn() };
  const ds = { query: vi.fn().mockResolvedValue([producto]), createQueryRunner: () => qr };
  const create = new ProductoCreateRepository(
    ds as unknown as DataSource, meta as unknown as MetaCatalogRepository,
  );
  const update = new ProductoUpdateRepository(
    ds as unknown as DataSource, meta as unknown as MetaCatalogRepository,
    { getProductoPorId: vi.fn().mockResolvedValue(producto) } as unknown as ProductoQueryRepository,
  );
  const calls = (fragment: string) => qr.query.mock.calls.filter(([sql]) => String(sql).includes(fragment));
  return {
    qr, meta, calls,
    execute: (mode: 'crear' | 'actualizar', retenciones: RetencionItemDto[] | undefined = [entrada]) =>
      mode === 'crear'
        ? create.crearProducto({ nombre: 'Producto', codigo_interno: 'P-42', medida_id: 1, retenciones }, empresaId)
        : update.actualizarProducto(productoId, { retenciones }, empresaId),
    update,
  };
}

beforeEach(() => {
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

for (const mode of ['crear', 'actualizar'] as const) {
  describe(`helper integrado al ${mode} producto`, () => {
    it.each([
      entrada,
      { ...entrada, tipo: 'VALOR_FIJO' as const, valor_fijo: 123 },
    ])('persiste siempre tipo y tarifa oficiales pese al payload %j', async dto => {
      const ctx = setup();
      await ctx.execute(mode, [dto]);
      expect(ctx.calls('INSERT INTO public.producto_retencion').map(([, params]) => params)).toEqual([
        [productoId, 21, 'PORCENTAJE', 15, null],
      ]);
      expect(ctx.calls('FROM public.retencion')[0][1]).toEqual([21, empresaId]);
      expect(ctx.qr.commitTransaction).toHaveBeenCalledOnce();
      expect(ctx.qr.rollbackTransaction).not.toHaveBeenCalled();
    });

    it('rechaza referencia enviada como 0% y revierte la transacción', async () => {
      const ctx = setup({ ...oficial, codigo: 'REF_RETEICA_MUNICIPAL', seleccionable: false, porcentaje: null });
      await expect(ctx.execute(mode, [{ ...entrada, porcentaje: 0 }]))
        .rejects.toThrow('La retención no es seleccionable para productos');
      expect(ctx.calls('INSERT INTO public.producto_retencion')).toHaveLength(0);
      expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
      expect(ctx.qr.commitTransaction).not.toHaveBeenCalled();
      expect(ctx.meta.sincronizarConMetaCatalog).not.toHaveBeenCalled();
      expect(ctx.meta.sincronizarDiferencialMeta).not.toHaveBeenCalled();
    });

    it('rechaza una nueva asociación de catálogo inactivo', async () => {
      const ctx = setup({ ...oficial, estado: 'inactivo' });
      await expect(ctx.execute(mode)).rejects.toThrow('No se puede asignar una retención inactiva');
      expect(ctx.calls('INSERT INTO public.producto_retencion')).toHaveLength(0);
      expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
      expect(ctx.qr.commitTransaction).not.toHaveBeenCalled();
    });

    it('rechaza un ID de otra empresa', async () => {
      const ctx = setup({ ...oficial, empresa_id: 8 });
      await expect(ctx.execute(mode)).rejects.toThrow('La retención no existe en la empresa');
      expect(ctx.calls('FROM public.retencion')[0][1]).toEqual([21, empresaId]);
      expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
    });

    it('mantiene edición manual legacy aun con metadata sin tarifa', async () => {
      const ctx = setup({ ...oficial, codigo: null, porcentaje: null, base_calculo: 'ESPECIAL' });
      await ctx.execute(mode, [{ ...entrada, tipo: 'VALOR_FIJO', valor_fijo: 1350.75 }]);
      expect(ctx.calls('INSERT INTO public.producto_retencion')[0][1]).toEqual([
        productoId, 21, 'VALOR_FIJO', null, 1350.75,
      ]);
    });

    it('rechaza valores manuales inválidos con rollback', async () => {
      const ctx = setup({ ...oficial, codigo: null });
      await expect(ctx.execute(mode, [{ ...entrada, porcentaje: Infinity }])).rejects.toThrow(BadRequestException);
      expect(ctx.calls('INSERT INTO public.producto_retencion')).toHaveLength(0);
      expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
    });
  });
}

describe('helper integrado a actualización: asociaciones previas', () => {
  it('lee IDs antes de DELETE por producto y empresa y conserva oficial inactiva válida', async () => {
    const ctx = setup({ ...oficial, estado: 'inactivo' }, [21]);
    await ctx.execute('actualizar', [{ ...entrada, tipo: 'VALOR_FIJO', valor_fijo: 123 }]);
    const [sql, params] = ctx.calls('SELECT pr.retencion_id')[0];
    expect(sql).toContain('pr.producto_id = $1 AND p.empresa_id = $2');
    expect(sql).toContain("pr.estado = 'activo'");
    expect(params).toEqual([productoId, empresaId]);
    const statements = ctx.qr.query.mock.calls.map(([statement]) => statement as string);
    expect(statements.indexOf(sql)).toBeLessThan(statements.findIndex(s => s.includes('DELETE FROM public.producto_retencion')));
    expect(ctx.calls('INSERT INTO public.producto_retencion')[0][1]).toEqual([
      productoId, 21, 'PORCENTAJE', 15, null,
    ]);
    expect(ctx.qr.commitTransaction).toHaveBeenCalledOnce();
  });

  it('conserva legacy inactiva existente con valor manual válido', async () => {
    const ctx = setup({ ...oficial, codigo: null, estado: 'inactivo' }, [21]);
    await ctx.execute('actualizar', [{ ...entrada, porcentaje: 3.75 }]);
    expect(ctx.calls('INSERT INTO public.producto_retencion')[0][1]).toEqual([
      productoId, 21, 'PORCENTAJE', 3.75, null,
    ]);
  });

  it('tener otra retención previa no habilita una nueva inactiva', async () => {
    const ctx = setup({ ...oficial, estado: 'inactivo' }, [22]);
    await expect(ctx.execute('actualizar')).rejects.toThrow('No se puede asignar una retención inactiva');
    expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
  });

  it.each([
    { seleccionable: false, porcentaje: null },
    { seleccionable: true, porcentaje: 101 },
  ])('ser existente no permite conservar referencia o tasa inválida %j', async cambios => {
    const ctx = setup({ ...oficial, estado: 'inactivo', ...cambios }, [21]);
    await expect(ctx.execute('actualizar')).rejects.toThrow(BadRequestException);
    expect(ctx.calls('INSERT INTO public.producto_retencion')).toHaveLength(0);
    expect(ctx.qr.rollbackTransaction).toHaveBeenCalledOnce();
  });

  it('permite quitar una asociación inactiva sin intentar revalidarla', async () => {
    const ctx = setup({ ...oficial, estado: 'inactivo' }, [21]);
    await ctx.execute('actualizar', []);
    expect(ctx.calls('DELETE FROM public.producto_retencion')).toHaveLength(1);
    expect(ctx.calls('FROM public.retencion')).toHaveLength(0);
    expect(ctx.qr.commitTransaction).toHaveBeenCalledOnce();
  });

  it('omitir retenciones no consulta ni altera asociaciones existentes', async () => {
    const ctx = setup({ ...oficial, estado: 'inactivo' }, [21]);
    await ctx.update.actualizarProducto(productoId, { precio_base: 1000 }, empresaId);
    expect(ctx.calls('public.producto_retencion')).toHaveLength(0);
    expect(ctx.calls('FROM public.retencion')).toHaveLength(0);
  });
});
