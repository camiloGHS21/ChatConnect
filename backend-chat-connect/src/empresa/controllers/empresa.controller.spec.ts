import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EmpresaController } from './empresa.controller.js';
import type { EmpresaRepository } from '../repositories/empresa.repository.js';

describe('EmpresaController', () => {
  const obtenerPerfil = vi.fn();
  const actualizarPerfil = vi.fn();
  let controller: EmpresaController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new EmpresaController({ obtenerPerfil, actualizarPerfil } as unknown as EmpresaRepository);
  });

  it('consulta la empresa 1 por defecto y convierte empresa_id', async () => {
    obtenerPerfil.mockResolvedValue({ id: 1 });
    await controller.obtenerPerfil();
    await controller.obtenerPerfil('7');
    expect(obtenerPerfil).toHaveBeenNthCalledWith(1, 1);
    expect(obtenerPerfil).toHaveBeenNthCalledWith(2, 7);
  });

  it('actualiza el perfil de la empresa indicada', async () => {
    const dto = { nombre_comercial: 'Empresa Nueva' };
    actualizarPerfil.mockResolvedValue({ id: 4, ...dto });
    await expect(controller.actualizarPerfil(dto, '4')).resolves.toMatchObject({ id: 4 });
    expect(actualizarPerfil).toHaveBeenCalledWith(4, dto);
  });
});
