import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { EmpresaModel } from '../models/empresa.model.js';
import { EmpresaRepository } from './empresa.repository.js';

describe('EmpresaRepository', () => {
  const findOne = vi.fn();
  const save = vi.fn();
  let repository: EmpresaRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    repository = new EmpresaRepository({ findOne, save } as unknown as Repository<EmpresaModel>);
  });

  it('obtiene exclusivamente la empresa solicitada', async () => {
    findOne.mockResolvedValue({ id: 7, nombre_comercial: 'Mi Empresa' });
    await expect(repository.obtenerPerfil(7)).resolves.toMatchObject({ id: 7 });
    expect(findOne).toHaveBeenCalledWith({ where: { id: 7 } });
  });

  it('lanza NotFound cuando la empresa no existe', async () => {
    findOne.mockResolvedValue(null);
    await expect(repository.obtenerPerfil(99)).rejects.toThrow(NotFoundException);
  });

  it('exige nombre comercial y valida el correo', async () => {
    findOne.mockResolvedValue({ id: 1, nombre_comercial: 'Actual' });
    await expect(repository.actualizarPerfil(1, { nombre_comercial: ' ' })).rejects.toThrow(BadRequestException);
    await expect(repository.actualizarPerfil(1, { nombre_comercial: 'Nueva', email: 'incorrecto' })).rejects.toThrow(BadRequestException);
    expect(save).not.toHaveBeenCalled();
  });

  it('normaliza y persiste toda la información empresarial', async () => {
    const current = { id: 1, nombre_comercial: 'Actual', categoria_producto_obligatoria: true } as EmpresaModel;
    findOne.mockResolvedValue(current);
    save.mockImplementation(async value => value);
    const result = await repository.actualizarPerfil(1, {
      nombre_comercial: '  Ferretería Central  ', razon_social: '  Central SAS ', nit: ' 900123 ',
      email: ' ventas@central.co ', telefono: ' 606123 ', whatsapp: ' 57300123 ',
      pais: ' Colombia ', departamento: ' Risaralda ', ciudad: ' Pereira ',
      direccion: ' Carrera 7 ', sector: ' Ferretería ', categoria_producto_obligatoria: false,
    });
    expect(result).toMatchObject({
      nombre_comercial: 'Ferretería Central', razon_social: 'Central SAS', nit: '900123',
      email: 'ventas@central.co', ciudad: 'Pereira', categoria_producto_obligatoria: false,
    });
    expect(save).toHaveBeenCalledWith(current);
    expect(result.updated_at).toBeInstanceOf(Date);
  });
});
