import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { InventarioRepository } from './inventario.repository.js';

describe('InventarioRepository — uncovered stock writes and filters (mocked SQL)', () => {
  const query = vi.fn();
  let repository: InventarioRepository;
  beforeEach(() => {
    vi.resetAllMocks();
    const transaction = vi.fn(async (work: (manager: { query: typeof query }) => unknown) => work({ query }));
    repository = new InventarioRepository({ query, transaction } as unknown as DataSource);
  });

  it('inserts the first inventory row with company and product scope', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const updated = { producto_id: 31, existencia: 12, reservado: 0 };
    const listar = vi.spyOn(repository, 'listar').mockResolvedValue([updated] as any);
    await expect(repository.ajustarStock(31, 12, 8)).resolves.toBe(updated);
    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining('id_producto = $1 AND empresa_id = $2'), [31, 8]);
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('WHERE empresa_id = $1 AND producto_id = $2'), [8, 31]);
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('INSERT INTO public.inventario'), [8, 31, 12]);
    expect(listar).toHaveBeenCalledExactlyOnceWith(8, { search: 'Tornillo' });
  });

  it('RNF-04: lee el inventario con FOR UPDATE dentro de una transacción', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([{ id_inventario: 101, existencia: 10, reservado: 2 }])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await repository.ajustarStock(31, 10, 8);
    expect(query.mock.calls[1][0]).toMatch(/FOR UPDATE/);
    expect((repository as any).dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  it('updates the first inventory row, keeps what is reserved there and clears extra rows', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([
        { id_inventario: 101, reservado: 1 },
        { id_inventario: 102, reservado: 2 },
        { id_inventario: 103 },
      ])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await expect(repository.ajustarStock(31, 5, 8)).resolves.toEqual({ producto_id: 31, existencia: 5 });
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('SET existencia = $1, reservado = $2'), [5, 3, 101]);
    expect(query).toHaveBeenNthCalledWith(4, expect.stringContaining('SET existencia = 0, reservado = 0'), [102]);
    expect(query).toHaveBeenNthCalledWith(5, expect.stringContaining('SET existencia = 0, reservado = 0'), [103]);
    expect(query).toHaveBeenCalledTimes(5);
  });

  it('RNF-04: rechaza dejar la existencia por debajo de lo reservado y no escribe nada', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([{ id_inventario: 101, existencia: 10, reservado: 4 }, { id_inventario: 102, existencia: 0, reservado: 2 }]);
    const listar = vi.spyOn(repository, 'listar');
    const error = await repository.ajustarStock(31, 5, 8).catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toMatch(/6 unidad\(es\) reservada/);
    expect(query).toHaveBeenCalledTimes(2);
    expect(listar).not.toHaveBeenCalled();
  });

  it('permite dejar la existencia exactamente igual a lo reservado', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([{ id_inventario: 101, reservado: 4 }])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await expect(repository.ajustarStock(31, 4, 8)).resolves.toBeDefined();
    expect(query).toHaveBeenNthCalledWith(3, expect.any(String), [4, 4, 101]);
  });

  const porVariante = [
    { id_inventario: 201, producto_variante_id: '11', existencia: 4, reservado: 1 },
    { id_inventario: 202, producto_variante_id: '12', existencia: 3, reservado: 0 },
    { id_inventario: 203, producto_variante_id: '11', existencia: 2, reservado: 1 },
  ];

  it('con inventario por variante cambia solo las filas de la variante elegida', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Taladro' }])
      .mockResolvedValueOnce(porVariante)
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await repository.ajustarStock(31, 9, 8, 11);
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('SET existencia = $1, reservado = $2'), [9, 2, 201]);
    expect(query).toHaveBeenNthCalledWith(4, expect.stringContaining('SET existencia = 0, reservado = 0'), [203]);
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('la reserva que limita el ajuste es la de esa variante, no la del producto', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Taladro' }])
      .mockResolvedValueOnce(porVariante)
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await expect(repository.ajustarStock(31, 0, 8, 12)).resolves.toBeDefined();
    expect(query).toHaveBeenNthCalledWith(3, expect.any(String), [0, 0, 202]);
  });

  it('crea la fila de una variante del producto que aún no tenía inventario', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Taladro' }])
      .mockResolvedValueOnce(porVariante)
      .mockResolvedValueOnce([{ '?column?': 1 }])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await repository.ajustarStock(31, 5, 8, 13);
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('FROM public.producto_variante'), [13, 31]);
    expect(query).toHaveBeenNthCalledWith(4, expect.stringContaining('producto_variante_id, existencia'), [8, 31, 13, 5]);
  });

  it.each([
    ['sin indicar variante', porVariante, undefined, /elige cuál ajustar/],
    ['con una variante ajena', porVariante, 99, /no pertenece/],
    ['sin unidades sueltas que ajustar', porVariante, 0, /no pertenece/],
    ['indicando variante en un producto de stock común', [{ id_inventario: 1, reservado: 0 }], 11, /no lleva inventario por variante/],
  ])('rechaza el ajuste %s y no escribe nada', async (_caso, filas, variante, mensaje) => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Taladro' }])
      .mockResolvedValueOnce(filas)
      .mockResolvedValue([]);
    const error = await repository.ajustarStock(31, 5, 8, variante as number | undefined).catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toMatch(mensaje as RegExp);
    expect(query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql.trim()))).toBe(false);
  });

  it.each([[-1], [1.5], [Number.NaN]])('rechaza la variante inválida %s sin abrir transacción', async (variante) => {
    await expect(repository.ajustarStock(31, 5, 8, variante as number)).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('listar devuelve las existencias por variante con nombre y disponible', async () => {
    query.mockResolvedValue([{
      id: '31', id_producto: '31', nombre: 'Taladro', existencia: 9, reservado: 1,
      variantes: [
        { id: 0, sku: null, nombre: null, existencia: 2, reservado: 0 },
        { id: 11, sku: 'TAL-110', nombre: '110V · Kit', existencia: 4, reservado: 1 },
        { id: 12, sku: 'TAL-220', nombre: null, existencia: 3, reservado: 0 },
      ],
    }]);
    const [item] = await repository.listar(8);
    expect(item.variantes.map((v) => [v.id, v.nombre, v.disponible])).toEqual([
      [0, 'Sin variante asignada', 2], [11, '110V · Kit', 3], [12, 'TAL-220', 3],
    ]);
  });

  it.each([[1.5], [Number.NaN], [-1]])('rechaza una existencia inválida (%s) sin abrir transacción', async (valor) => {
    await expect(repository.ajustarStock(31, valor as number, 8)).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('sumar: agrega la cantidad a la existencia que hay dentro de la transacción', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([{ id_inventario: 101, existencia: 10, reservado: 2 }, { id_inventario: 102, existencia: 4, reservado: 1 }])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await expect(repository.ajustarStock(31, 3, 8, undefined, true)).resolves.toEqual({ producto_id: 31, existencia: 17 });
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('SET existencia = $1, reservado = $2'), [17, 3, 101]);
  });

  it('sumar: crea la fila de inventario con la cantidad si el producto no tenía', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    await repository.ajustarStock(31, 3, 8, undefined, true);
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('INSERT INTO public.inventario'), [8, 31, 3]);
  });

  it.each([[0], [1.5], [Number.NaN]])('sumar: rechaza la cantidad %s sin tocar la base', async (cantidad) => {
    await expect(repository.ajustarStock(31, cantidad, 8, undefined, true)).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('quitar: resta de la existencia actual y no deja bajar de cero ni de lo reservado', async () => {
    const preparar = () => query.mockReset()
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([{ id_inventario: 101, existencia: 10, reservado: 2 }])
      .mockResolvedValue([]);
    vi.spyOn(repository, 'listar').mockResolvedValue([]);
    preparar();
    await expect(repository.ajustarStock(31, -3, 8, undefined, true)).resolves.toEqual({ producto_id: 31, existencia: 7 });
    preparar();
    await expect(repository.ajustarStock(31, -11, 8, undefined, true)).rejects.toThrow(/solo hay 10/);
    preparar();
    await expect(repository.ajustarStock(31, -9, 8, undefined, true)).rejects.toThrow(/reservada/);
  });

  it('quitar: exige la variante en vez de crearla desde las opciones', async () => {
    await expect(repository.ajustarStock(31, -1, 8, undefined, true, [62])).rejects.toThrow(/indica la variante/);
    expect(query).not.toHaveBeenCalled();
  });

  it('returns the exact product from the refreshed search result', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([{ id_inventario: 101 }])
      .mockResolvedValueOnce([]);
    const item = { producto_id: 31, existencia: 9 };
    vi.spyOn(repository, 'listar').mockResolvedValue([{ producto_id: 30 }, item] as any);
    await expect(repository.ajustarStock(31, 9)).resolves.toBe(item);
    expect(query).toHaveBeenNthCalledWith(1, expect.any(String), [31, 1]);
  });

  it('stops after a rejected write instead of returning successful stock', async () => {
    query
      .mockResolvedValueOnce([{ id_producto: 31, nombre: 'Tornillo' }])
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('inventory write failed'));
    const listar = vi.spyOn(repository, 'listar');
    await expect(repository.ajustarStock(31, 12, 8)).rejects.toThrow('inventory write failed');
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
