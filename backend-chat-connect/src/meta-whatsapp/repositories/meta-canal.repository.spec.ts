import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaCanalRepository } from './meta-canal.repository.js';

// typeorm no carga sus decoradores bajo Vitest en este entorno; se aíslan entidad e inyección.
vi.mock('../models/meta-whatsapp.model.js', () => ({ CanalModel: class {} }));
vi.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

describe('MetaCanalRepository', () => {
  const findOne = vi.fn();
  const create = vi.fn((valores: object) => ({ ...valores }));
  const save = vi.fn(async (canal: object) => canal);
  let repo: MetaCanalRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    create.mockImplementation((valores: object) => ({ ...valores }));
    save.mockImplementation(async (canal: object) => canal);
    repo = new MetaCanalRepository({ findOne, create, save } as never);
  });

  it('busca el canal de WhatsApp/Meta únicamente de la empresa indicada', async () => {
    findOne.mockResolvedValue(null);
    await repo.obtener(7);
    expect(findOne).toHaveBeenCalledWith({
      where: { empresaId: 7, tipo: 'whatsapp', proveedor: 'meta' },
      order: { id: 'ASC' },
    });
  });

  it('crea el canal pendiente cuando no existe', async () => {
    findOne.mockResolvedValue(null);
    const canal = await repo.guardar(7, { phoneNumberId: 'PH1', wabaId: 'W', config: { a: 1 } });
    expect(canal).toMatchObject({ empresaId: 7, tipo: 'whatsapp', proveedor: 'meta', estado: 'pendiente', phoneNumberId: 'PH1', wabaId: 'W', configuracion: { a: 1 } });
  });

  it('exige phone_number_id para crear', async () => {
    findOne.mockResolvedValue(null);
    await expect(repo.guardar(7, {})).rejects.toThrow(BadRequestException);
    expect(save).not.toHaveBeenCalled();
  });

  it('impide tomar el phone_number_id de otra empresa', async () => {
    findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 9, empresaId: '3', phoneNumberId: 'PH1' });
    await expect(repo.guardar(7, { phoneNumberId: 'PH1' })).rejects.toThrow(ConflictException);
    expect(save).not.toHaveBeenCalled();
  });

  it('actualiza el canal existente fusionando la configuración sin perder datos', async () => {
    const existente = { id: 4, empresaId: 7, phoneNumberId: 'PH1', estado: 'activo', configuracion: { registrado: true } };
    findOne.mockResolvedValueOnce(existente).mockResolvedValueOnce({ ...existente, empresaId: '7' });
    const canal = await repo.guardar(7, { phoneNumber: '+57 300', config: { verificado: true } });
    expect(canal).toMatchObject({ estado: 'activo', phoneNumber: '+57 300', configuracion: { registrado: true, verificado: true } });
  });

  it('anota avances y opcionalmente cambia el estado', async () => {
    const canal = { configuracion: { x: 1 }, estado: 'pendiente' } as never;
    await repo.anotar(canal, { y: 2 }, 'activo');
    expect(save).toHaveBeenCalledWith({ configuracion: { x: 1, y: 2 }, estado: 'activo' });
  });
});
