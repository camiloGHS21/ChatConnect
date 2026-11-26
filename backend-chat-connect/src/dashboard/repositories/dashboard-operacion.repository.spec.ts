import { describe, beforeEach, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { DashboardOperacionRepository } from './dashboard-operacion.repository.js';

describe('DashboardOperacionRepository', () => {
  let repo: DashboardOperacionRepository;
  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new DashboardOperacionRepository(mockDataSource);
  });

  it('contarClientes filtra por tipo cliente/ambos activos', async () => {
    mockQuery.mockResolvedValueOnce([{ total: '23' }]);

    await expect(repo.contarClientes(1)).resolves.toBe(23);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('FROM public.tercero');
    expect(sql).toContain("tipo_tercero IN ('cliente', 'ambos')");
    expect(sql).toContain("estado = 'activo'");
    expect(params).toEqual([1]);
  });

  it('contarClientes retorna 0 sin filas', async () => {
    mockQuery.mockResolvedValueOnce([]);
    await expect(repo.contarClientes(1)).resolves.toBe(0);
  });

  it('kpisPedidos mapea los cuatro indicadores y los convierte a número', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        total_pedidos: '40',
        ventas_total: '1250000',
        pedidos_hoy: '5',
        monto_hoy: '90000',
      },
    ]);

    await expect(repo.kpisPedidos(2)).resolves.toEqual({
      total_pedidos: 40,
      ventas_total: 1250000,
      pedidos_hoy: 5,
      monto_hoy: 90000,
    });

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('FROM public.pedido');
    expect(sql).toContain('date_trunc');
    expect(params).toEqual([2]);
  });

  it('kpisPedidos retorna ceros sin filas', async () => {
    mockQuery.mockResolvedValueOnce([]);

    await expect(repo.kpisPedidos(1)).resolves.toEqual({
      total_pedidos: 0,
      ventas_total: 0,
      pedidos_hoy: 0,
      monto_hoy: 0,
    });
  });

  it('kpisInventario expone activos, críticos y disponible total', async () => {
    mockQuery.mockResolvedValueOnce([
      { productos_activos: '30', criticos: '4', disponible_total: '210' },
    ]);

    await expect(repo.kpisInventario(1)).resolves.toEqual({
      productos_activos: 30,
      stock_criticos: 4,
      stock_disponible_total: 210,
    });

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('WITH inv AS');
    expect(sql).toContain("estado_producto = 'activo'");
    expect(params).toEqual([1]);
  });

  it('kpisInventario retorna ceros sin filas', async () => {
    mockQuery.mockResolvedValueOnce([]);

    await expect(repo.kpisInventario(1)).resolves.toEqual({
      productos_activos: 0,
      stock_criticos: 0,
      stock_disponible_total: 0,
    });
  });

  it('ultimosPedidos mapea filas y usa el límite por defecto de 4', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        id: '12',
        numero_pedido: 'PED-12',
        cliente_nombre: 'Camilo Grajales',
        whatsapp: '',
        tipo_entrega: null,
        direccion_entrega: null,
        total: '68000',
        estado: null,
        fecha: '16/10/2026 09:30 AM',
      },
    ]);

    const res = await repo.ultimosPedidos(1);

    expect(res).toEqual([
      {
        id: 12,
        numero_pedido: 'PED-12',
        cliente_nombre: 'Camilo Grajales',
        whatsapp: '',
        tipo_entrega: null,
        direccion_entrega: null,
        total: 68000,
        estado: null,
        fecha: '16/10/2026 09:30 AM',
      },
    ]);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('LEFT JOIN public.tercero t');
    expect(sql).toContain('ORDER BY p.id_pedido DESC');
    expect(params).toEqual([1, 4]);
  });

  it('ultimosPedidos usa 0 como total por defecto y respeta el límite', async () => {
    mockQuery.mockResolvedValueOnce([
      { id: '1', numero_pedido: 'PED-1', total: null, cliente_nombre: 'X' },
    ]);

    const res = await repo.ultimosPedidos(1, 10);

    expect(res[0].total).toBe(0);
    expect(mockQuery.mock.calls[0][1]).toEqual([1, 10]);
  });

  it('zonasEntrega agrupa por ciudad y usa límite por defecto de 6', async () => {
    mockQuery.mockResolvedValueOnce([
      { name: 'Pereira', amount: '8' },
      { name: 'Sin ciudad registrada', amount: null },
    ]);

    const res = await repo.zonasEntrega(1);

    expect(res).toEqual([
      { name: 'Pereira', amount: 8 },
      { name: 'Sin ciudad registrada', amount: 0 },
    ]);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain("'Sin ciudad registrada'");
    expect(params).toEqual([1, 6]);
  });

  it('topProductos mapea SKU, categoria y unidades con límite por defecto de 5', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        id: '9',
        nombre: 'Taladro',
        sku: 'FER-0009',
        categoria: 'Herramientas',
        pedidos: '6',
        unidades: '11',
        precio: '180000.00',
        disponible: '3',
      },
    ]);

    const res = await repo.topProductos(1);

    expect(res).toEqual([
      {
        id: 9,
        nombre: 'Taladro',
        sku: 'FER-0009',
        categoria: 'Herramientas',
        pedidos: 6,
        unidades: 11,
        precio: 180000,
        disponible: 3,
      },
    ]);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('GROUP BY p.id_producto');
    expect(sql).toContain('ORDER BY unidades DESC');
    expect(params).toEqual([1, 5]);
  });

  it('topProductos aplica ceros por defecto en los campos ausentes', async () => {
    mockQuery.mockResolvedValueOnce([{ id: '9', nombre: 'X' }]);

    const [p] = await repo.topProductos(1, 2);

    expect(p.pedidos).toBe(0);
    expect(p.unidades).toBe(0);
    expect(p.precio).toBe(0);
    expect(p.disponible).toBe(0);
    expect(mockQuery.mock.calls[0][1]).toEqual([1, 2]);
  });

  it('seriePedidosMensual agrupa por mes los últimos 12 meses', async () => {
    mockQuery.mockResolvedValueOnce([
      { ym: '2026-10', total: '4' },
      { ym: '2026-08', total: '2' },
    ]);

    const serie = await repo.seriePedidosMensual(1);

    expect(serie).toEqual([
      { ym: '2026-10', total: 4 },
      { ym: '2026-08', total: 2 },
    ]);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain("to_char(created_at, 'YYYY-MM')");
    expect(params).toEqual([1]);
  });
});
