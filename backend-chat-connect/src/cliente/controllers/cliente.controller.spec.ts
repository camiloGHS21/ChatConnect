import { describe, beforeEach, it, expect, vi } from 'vitest';
import { ClienteController } from './cliente.controller.js';
import type { ClienteRepository } from '../repositories/cliente.repository.js';

describe('ClienteController', () => {
  const listar = vi.fn();
  const obtenerKpis = vi.fn();
  const obtenerPorId = vi.fn();
  const crear = vi.fn();
  const actualizar = vi.fn();
  const repo = {
    listar,
    obtenerKpis,
    obtenerPorId,
    crear,
    actualizar,
  } as unknown as ClienteRepository;

  let controller: ClienteController;

  beforeEach(() => {
    vi.resetAllMocks();
    controller = new ClienteController(repo);
  });

  it('listar delega con la empresa por defecto 1 y el filtro de búsqueda', async () => {
    listar.mockResolvedValue([]);

    await controller.listar(undefined, 'Camilo');

    expect(listar).toHaveBeenCalledWith(1, { search: 'Camilo' });
  });

  it('listar convierte empresa_id recibido como string a número', async () => {
    listar.mockResolvedValue([]);

    await controller.listar('7', undefined);

    expect(listar).toHaveBeenCalledWith(7, { search: undefined });
  });

  it('obtenerKpis delega con la empresa por defecto 1', async () => {
    obtenerKpis.mockResolvedValue({ total_clientes: 0 });

    await expect(controller.obtenerKpis(undefined)).resolves.toEqual({ total_clientes: 0 });
    expect(obtenerKpis).toHaveBeenCalledWith(1);
  });

  it('obtenerKpis convierte empresa_id a número', async () => {
    obtenerKpis.mockResolvedValue({});

    await controller.obtenerKpis('3');

    expect(obtenerKpis).toHaveBeenCalledWith(3);
  });

  it('obtenerPorId delega el id y la empresa por defecto 1', async () => {
    obtenerPorId.mockResolvedValue({ id: 179 });

    await controller.obtenerPorId(179, undefined);

    expect(obtenerPorId).toHaveBeenCalledWith(179, 1);
  });

  it('obtenerPorId convierte empresa_id a número', async () => {
    obtenerPorId.mockResolvedValue({});

    await controller.obtenerPorId(5, '9');

    expect(obtenerPorId).toHaveBeenCalledWith(5, 9);
  });

  it('crear delega el dto y la empresa por defecto 1', async () => {
    const dto = { tipo_persona: 'natural', nombre: 'Camilo' } as any;
    crear.mockResolvedValue({ id: 1 });

    await controller.crear(dto, undefined);

    expect(crear).toHaveBeenCalledWith(dto, 1);
  });

  it('crear convierte empresa_id a número', async () => {
    const dto = {} as any;
    crear.mockResolvedValue({});

    await controller.crear(dto, '4');

    expect(crear).toHaveBeenCalledWith(dto, 4);
  });

  it('actualizar delega el id, el dto y la empresa por defecto 1', async () => {
    const dto = { ciudad: 'Pereira' } as any;
    actualizar.mockResolvedValue({ id: 179 });

    await controller.actualizar(179, dto, undefined);

    expect(actualizar).toHaveBeenCalledWith(179, dto, 1);
  });

  it('actualizar convierte empresa_id a número', async () => {
    const dto = {} as any;
    actualizar.mockResolvedValue({});

    await controller.actualizar(8, dto, '6');

    expect(actualizar).toHaveBeenCalledWith(8, dto, 6);
  });
});
