import { describe, beforeEach, it, expect, vi } from 'vitest';
import { InventarioController } from './inventario.controller.js';
import type { InventarioRepository } from '../repositories/inventario.repository.js';

describe('InventarioController', () => {
  const listar = vi.fn();
  const obtenerKpis = vi.fn();
  const ajustarStock = vi.fn();
  const repo = {
    listar,
    obtenerKpis,
    ajustarStock,
  } as unknown as InventarioRepository;

  let controller: InventarioController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new InventarioController(repo);
  });

  it('listar delega con la empresa por defecto 1 y los filtros de búsqueda y nivel', async () => {
    listar.mockResolvedValue([]);

    await controller.listar(undefined, 'taladro', 'critico');

    expect(listar).toHaveBeenCalledWith(1, { search: 'taladro', filterLevel: 'critico' });
  });

  it('listar convierte empresa_id a número', async () => {
    listar.mockResolvedValue([]);

    await controller.listar('8', undefined, undefined);

    expect(listar).toHaveBeenCalledWith(8, { search: undefined, filterLevel: undefined });
  });

  it('obtenerKpis delega con la empresa por defecto 1', async () => {
    obtenerKpis.mockResolvedValue({ existencias: 0 });

    await expect(controller.obtenerKpis(undefined)).resolves.toEqual({ existencias: 0 });
    expect(obtenerKpis).toHaveBeenCalledWith(1);
  });

  it('obtenerKpis convierte empresa_id a número', async () => {
    obtenerKpis.mockResolvedValue({});

    await controller.obtenerKpis('2');

    expect(obtenerKpis).toHaveBeenCalledWith(2);
  });

  it('ajustarStock delega el productoId, la existencia numérica y la empresa por defecto 1', async () => {
    ajustarStock.mockResolvedValue({ ok: true });

    await controller.ajustarStock(15, { existencia: 42, motivo: 'conteo' }, undefined);

    expect(ajustarStock).toHaveBeenCalledWith(15, 42, 1, undefined);
  });

  it('ajustarStock convierte la existencia a número y empresa_id a número', async () => {
    ajustarStock.mockResolvedValue({});

    await controller.ajustarStock(3, { existencia: '7' as unknown as number }, '4');

    expect(ajustarStock).toHaveBeenCalledWith(3, 7, 4, undefined);
  });

  it('ajustarStock delega la variante como número, incluida la «sin variante» (0)', async () => {
    ajustarStock.mockResolvedValue({});

    await controller.ajustarStock(3, { existencia: 7, variante_id: '12' as unknown as number }, '4');
    await controller.ajustarStock(3, { existencia: 0, variante_id: 0 }, '4');

    expect(ajustarStock).toHaveBeenNthCalledWith(1, 3, 7, 4, 12);
    expect(ajustarStock).toHaveBeenNthCalledWith(2, 3, 0, 4, 0);
  });

  it('ajustarStock con incremento delega la suma en lugar de fijar la existencia', async () => {
    ajustarStock.mockResolvedValue({});

    await controller.ajustarStock(3, { incremento: '3' as unknown as number, variante_id: 12 }, '4');

    expect(ajustarStock).toHaveBeenCalledWith(3, 3, 4, 12, true);
  });
});
