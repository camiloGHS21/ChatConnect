import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { InventarioRepository } from './inventario.repository.js';

describe('InventarioRepository — uncovered stock writes and filters (mocked SQL)', () => {
  const query = vi.fn();
  let repository: InventarioRepository;
  beforeEach(() => {
    vi.resetAllMocks();
    repository = new InventarioRepository({ query } as unknown as DataSource);
  });

  it('inserts the first inventory row with company and product scope', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const updated = { producto_id: 31, existencia: 12, reservado: 0 };
    const listar = vi
      .spyOn(repository, 'listar')
      .mockResolvedValue([updated] as any);
    await expect(repository.ajustarStock(31, 12, 8)).resolves.toBe(updated);
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('id_producto = $1 AND empresa_id = $2'),
      [31, 8],
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('WHERE empresa_id = $1 AND producto_id = $2'),
      [8, 31],
    );
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO public.inventario'),
      [8, 31, 12],
    );
    expect(listar).toHaveBeenCalledExactlyOnceWith(8, { search: 'Tornillo' });
  });

  it('updates the first inventory row and clears extra physical stock rows', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([
        { id_inventario: 101 },
        { id_inventario: 102 },
        { id_inventario: 103 },
      ])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await expect(repository.ajustarStock(31, 0, 8)).resolves.toEqual({
      producto_id: 31,
      existencia: 0,
    });
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('SET existencia = $1'),
      [0, 101],
    );
    expect(query).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('SET existencia = 0'),
      [102],
    );
    expect(query).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining('SET existencia = 0'),
      [103],
    );
    expect(query).toHaveBeenCalledTimes(5);
  });

  it('returns the exact product from the refreshed search result', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([{ id_inventario: 101 }])
      .mockResolvedValueOnce([]);
    const item = { producto_id: 31, existencia: 9 };
    vi.spyOn(repository, 'listar').mockResolvedValue([
      { producto_id: 30 },
      item,
    ] as any);
    await expect(repository.ajustarStock(31, 9)).resolves.toBe(item);
    expect(query).toHaveBeenNthCalledWith(1, expect.any(String), [31, 1]);
  });

  it('stops after a rejected write instead of returning successful stock', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('inventory write failed'));
    const listar = vi.spyOn(repository, 'listar');
    await expect(repository.ajustarStock(31, 12, 8)).rejects.toThrow(
      'inventory write failed',
    );
    expect(listar).not.toHaveBeenCalled();
  });

  it.each([
    ['critical', '<= 5'],
    ['normal', '> 5'],
  ] as const)(
    'uses parameterized normalized search and the %s stock filter',
    async (filterLevel, comparison) => {
      query.mockResolvedValue([]);
      await repository.listar(8, { search: "  TORNILLO'  ", filterLevel });
      const [sql, params] = query.mock.calls[0];
      expect(params).toEqual([8, "%tornillo'%"]);
      expect(sql).toContain('LOWER(p.nombre) LIKE $2');
      expect(sql).toContain(`COALESCE(inv.reservado, 0)) ${comparison}`);
      expect(sql).not.toContain("TORNILLO'");
    },
  );

  it('does not apply an empty search or unrecognized stock filter', async () => {
    query.mockResolvedValue([]);
    await repository.listar(8, { search: '  ', filterLevel: 'unknown' });
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual([8]);
    expect(sql).not.toContain('LIKE');
    expect(sql).not.toContain('<= 5');
    expect(sql).not.toContain('> 5');
  });

  it('returns zero KPI values when the aggregate query returns no row', async () => {
    query.mockResolvedValue([]);
    await expect(repository.obtenerKpis()).resolves.toEqual({
      totalProductos: 0,
      totalExistencia: 0,
      totalReservado: 0,
      totalDisponible: 0,
      totalCriticos: 0,
    });
    expect(query).toHaveBeenCalledExactlyOnceWith(expect.any(String), [1]);
  });
});
