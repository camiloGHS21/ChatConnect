import { describe, beforeEach, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { InventarioRepository } from './inventario.repository.js';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('InventarioRepository', () => {
  let repo: InventarioRepository;
  const mockQuery = vi.fn();
  const mockDataSource = {
    query: mockQuery,
    transaction: (work: (manager: { query: typeof mockQuery }) => unknown) => work({ query: mockQuery }),
  } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new InventarioRepository(mockDataSource);
  });

  it('listar retorna productos con cálculos de disponibilidad', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        id: '1',
        id_producto: '1',
        nombre: 'Taladro Percutor',
        sku: 'FER-0001',
        categoria: 'Herramientas',
        existencia: 10,
        reservado: 2,
        disponible: 8,
      },
    ]);

    const items = await repo.listar(1);
    expect(items).toHaveLength(1);
    expect(items[0].existencia).toBe(10);
    expect(items[0].reservado).toBe(2);
    expect(items[0].disponible).toBe(8);
  });

  it('obtenerKpis retorna número de productos y consolidado de existencias', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        total_productos: 48,
        total_existencia: 150,
        total_reservado: 12,
        total_disponible: 138,
        total_criticos: 4,
      },
    ]);

    const kpis = await repo.obtenerKpis(1);
    expect(kpis.totalProductos).toBe(48);
    expect(kpis.totalExistencia).toBe(150);
    expect(kpis.totalReservado).toBe(12);
    expect(kpis.totalDisponible).toBe(138);
    expect(kpis.totalCriticos).toBe(4);
  });

  it('ajustarStock rechaza valores negativos', async () => {
    await expect(repo.ajustarStock(1, -5, 1)).rejects.toThrow(BadRequestException);
  });

  it('ajustarStock lanza NotFound si producto no existe', async () => {
    mockQuery.mockResolvedValueOnce([]); // prod query returns empty
    await expect(repo.ajustarStock(999, 10, 1)).rejects.toThrow(NotFoundException);
  });
});
