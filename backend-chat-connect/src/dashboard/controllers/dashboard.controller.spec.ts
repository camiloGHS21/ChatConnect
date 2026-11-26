import { describe, beforeEach, it, expect, vi } from 'vitest';
import { DashboardController } from './dashboard.controller.js';
import type { DashboardRepository } from '../repositories/dashboard.repository.js';

describe('DashboardController', () => {
  const obtenerResumen = vi.fn();
  const repo = { obtenerResumen } as unknown as DashboardRepository;

  let controller: DashboardController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new DashboardController(repo);
  });

  it('obtenerResumen delega con la empresa por defecto 1', async () => {
    obtenerResumen.mockResolvedValue({ kpis: {} });

    await expect(controller.obtenerResumen(undefined)).resolves.toEqual({ kpis: {} });
    expect(obtenerResumen).toHaveBeenCalledWith(1);
  });

  it('obtenerResumen convierte empresa_id recibido como string a número', async () => {
    obtenerResumen.mockResolvedValue({});

    await controller.obtenerResumen('6');

    expect(obtenerResumen).toHaveBeenCalledWith(6);
  });
});
