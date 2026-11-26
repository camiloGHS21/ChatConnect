import { describe, beforeEach, it, expect, vi } from 'vitest';
import { EmpresaLimpiezaController } from './empresa-limpieza.controller.js';
import type { EmpresaLimpiezaRepository } from '../repositories/empresa-limpieza.repository.js';

describe('EmpresaLimpiezaController', () => {
  const getResumenDatos = vi.fn();
  const purgarDatos = vi.fn();
  const repo = { getResumenDatos, purgarDatos } as unknown as EmpresaLimpiezaRepository;

  let controller: EmpresaLimpiezaController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new EmpresaLimpiezaController(repo);
  });

  it('getResumen delega con la empresa por defecto 1', async () => {
    getResumenDatos.mockResolvedValue({ clientes: 0 });

    await expect(controller.getResumen(undefined)).resolves.toEqual({ clientes: 0 });
    expect(getResumenDatos).toHaveBeenCalledWith(1);
  });

  it('getResumen convierte empresa_id a número', async () => {
    getResumenDatos.mockResolvedValue({});

    await controller.getResumen('5');

    expect(getResumenDatos).toHaveBeenCalledWith(5);
  });

  it('purgarDatos delega el dto y la empresa por defecto 1', async () => {
    const dto = { confirmacion: 'ELIMINAR', eliminarPedidos: true } as any;
    purgarDatos.mockResolvedValue({ ok: true });

    await controller.purgarDatos(dto, undefined);

    expect(purgarDatos).toHaveBeenCalledWith(dto, 1);
  });

  it('purgarDatos prioriza el empresa_id del dto sobre el query param', async () => {
    const dto = { confirmacion: 'ELIMINAR', empresa_id: 9 } as any;
    purgarDatos.mockResolvedValue({});

    await controller.purgarDatos(dto, '3');

    expect(purgarDatos).toHaveBeenCalledWith(dto, 9);
  });

  it('purgarDatos convierte empresa_id del query cuando el dto no lo trae', async () => {
    const dto = { confirmacion: 'ELIMINAR' } as any;
    purgarDatos.mockResolvedValue({});

    await controller.purgarDatos(dto, '7');

    expect(purgarDatos).toHaveBeenCalledWith(dto, 7);
  });
});
