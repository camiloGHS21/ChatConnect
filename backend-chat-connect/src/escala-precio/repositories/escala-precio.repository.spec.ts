import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EscalaPrecioRepository } from './escala-precio.repository.js';

describe('EscalaPrecioRepository (RF-06)', () => {
  const query = vi.fn();
  const transaction = vi.fn(async (trabajo: (m: { query: typeof query }) => unknown) => trabajo({ query }));
  let repo: EscalaPrecioRepository;
  const producto = { id_producto: 5, precio_impuesto: '1200' };
  const fila = { lista_precio_id: 1, cantidad_minima: 1, cantidad_maxima: 9, precio: 1000 };

  beforeEach(() => {
    vi.resetAllMocks();
    transaction.mockImplementation(async (trabajo) => trabajo({ query }));
    repo = new EscalaPrecioRepository({ query, transaction } as never);
  });

  describe('listar', () => {
    it('exige que el producto sea de la empresa y devuelve números', async () => {
      query.mockResolvedValueOnce([producto]).mockResolvedValueOnce([{ id: '9', lista_precio_id: '1', precio: '1000.00', cantidad_minima: 1 }]);
      const r = await repo.listar(7, 5);
      expect(query.mock.calls[0][1]).toEqual([5, 7]);
      expect(query.mock.calls[1][1]).toEqual([7, 5]);
      expect(r).toEqual([{ id: 9, lista_precio_id: 1, precio: 1000, cantidad_minima: 1 }]);
    });

    it('404 si el producto no es de la empresa', async () => {
      query.mockResolvedValueOnce([]);
      await expect(repo.listar(7, 999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('reemplazar', () => {
    it('valida antes de tocar la base de datos', async () => {
      await expect(repo.reemplazar(7, 5, [{ ...fila, precio: -1 }])).rejects.toThrow(BadRequestException);
      expect(transaction).not.toHaveBeenCalled();
      expect(query).not.toHaveBeenCalled();
    });

    /** Doble de la base: responde según la sentencia, para no depender del orden de las consultas. */
    const baseConListas = (ids: number[]) =>
      query.mockImplementation(async (sql: string) => {
        if (/FROM public\.producto WHERE/.test(sql)) return [producto];
        if (/FROM public\.lista_precio WHERE/.test(sql)) return ids.map((id) => ({ id_lista_precio: String(id) }));
        return [];
      });

    it('borra e inserta dentro de una transacción, acotado a la empresa', async () => {
      baseConListas([1]);
      await repo.reemplazar(7, 5, [fila, { ...fila, cantidad_minima: 10, cantidad_maxima: null, precio: 900 }]);
      const sqls = query.mock.calls.map((c) => String(c[0]));
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(sqls.some((s) => /DELETE FROM public\.precio WHERE empresa_id = \$1 AND producto_id = \$2/.test(s))).toBe(true);
      const inserts = query.mock.calls.filter((c) => /INSERT INTO public\.precio/.test(String(c[0])));
      expect(inserts).toHaveLength(2);
      expect(inserts[0][1].slice(0, 3)).toEqual([7, 5, 1]);
      expect(inserts[1][1][3]).toBe(900);
      expect(sqls.indexOf(sqls.find((s) => /DELETE FROM public\.precio/.test(s))!)).toBeLessThan(sqls.findIndex((s) => /INSERT INTO/.test(s)));
    });

    it('rechaza una lista de precios que no es de la empresa y no borra nada', async () => {
      baseConListas([]);
      await expect(repo.reemplazar(7, 5, [{ ...fila, lista_precio_id: 77 }])).rejects.toThrow(/lista de precios 77 no existe/);
      expect(query.mock.calls.some((c) => /DELETE|INSERT/.test(String(c[0])))).toBe(false);
    });

    it('una lista vacía solo borra las escalas del producto', async () => {
      baseConListas([]);
      await repo.reemplazar(7, 5, []);
      expect(query.mock.calls.some((c) => /DELETE FROM public\.precio/.test(String(c[0])))).toBe(true);
      expect(query.mock.calls.some((c) => /INSERT INTO public\.precio/.test(String(c[0])))).toBe(false);
    });
  });

  describe('calcular', () => {
    it('devuelve la escala vigente que cubre la cantidad', async () => {
      query.mockResolvedValueOnce([producto]).mockResolvedValueOnce([{ id_precio: '3', precio: '900.00', moneda: 'COP' }]);
      const r = await repo.calcular(7, 5, { cantidad: '20', listaPrecioId: '2' });
      expect(r).toEqual({ precio: 900, moneda: 'COP', cantidad: 20, origen: 'escala', escala_id: 3 });
      expect(query.mock.calls[1][1].slice(0, 4)).toEqual([7, 5, 2, 20]);
    });

    it('sin escala usa el precio de la lista y, sin lista, el del producto', async () => {
      query.mockResolvedValueOnce([producto]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ precio_venta: '1100' }]);
      expect(await repo.calcular(7, 5, { cantidad: 1, listaPrecioId: 2 })).toMatchObject({ precio: 1100, origen: 'lista' });
      query.mockReset();
      query.mockResolvedValueOnce([producto]);
      expect(await repo.calcular(7, 5, { cantidad: 1 })).toMatchObject({ precio: 1200, origen: 'producto' });
    });

    it.each([[0], ['abc'], [1.5], [undefined]])('rechaza la cantidad inválida (%s)', async (cantidad) => {
      await expect(repo.calcular(7, 5, { cantidad })).rejects.toThrow(BadRequestException);
      expect(query).not.toHaveBeenCalled();
    });

    it('rechaza una lista de precios inválida', async () => {
      await expect(repo.calcular(7, 5, { cantidad: 1, listaPrecioId: 'x' })).rejects.toThrow(/lista_precio_id/);
    });
  });
});
