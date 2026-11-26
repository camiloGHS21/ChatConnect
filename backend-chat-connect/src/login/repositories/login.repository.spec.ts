import { describe, beforeEach, it, expect, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { FindOperator, ILike } from 'typeorm';
import { LoginRepository } from './login.repository.js';
import type { UsuarioModel } from '../models/login.model.js';

describe('LoginRepository', () => {
  let repo: LoginRepository;
  const findOne = vi.fn();
  const update = vi.fn();
  const mockRepository = {
    findOne,
    update,
  } as unknown as Repository<UsuarioModel>;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new LoginRepository(mockRepository);
  });

  it('findByEmail normaliza el email y busca con ILike incluyendo la relación empresa', async () => {
    findOne.mockResolvedValueOnce({ id: 1, email: 'camilo@correo.com' } as UsuarioModel);

    const res = await repo.findByEmail('  Camilo@Correo.COM  ');

    expect(res).toEqual({ id: 1, email: 'camilo@correo.com' });
    expect(findOne).toHaveBeenCalledTimes(1);

    const [options] = findOne.mock.calls[0] as [
      { where: { email: FindOperator<string> }; relations: { empresa: boolean } },
    ];
    expect(options.relations).toEqual({ empresa: true });
    expect(options.where.email).toBeInstanceOf(FindOperator);
    expect(options.where.email.type).toBe('ilike');
    expect(options.where.email.value).toBe('camilo@correo.com');
    expect(options.where.email).toEqual(ILike('camilo@correo.com'));
  });

  it('findByEmail retorna null cuando el usuario no existe', async () => {
    findOne.mockResolvedValueOnce(null);

    const res = await repo.findByEmail('nadie@correo.com');

    expect(res).toBeNull();
    expect(findOne).toHaveBeenCalledTimes(1);
  });

  it('updatePassword actualiza el hash y la fecha de modificación', async () => {
    update.mockResolvedValueOnce(undefined);

    await repo.updatePassword(7, 'hash-bcrypt-nuevo');

    expect(update).toHaveBeenCalledTimes(1);
    const [id, payload] = update.mock.calls[0] as [
      number,
      { password_hash: string; updated_at: Date },
    ];
    expect(id).toBe(7);
    expect(payload.password_hash).toBe('hash-bcrypt-nuevo');
    expect(payload.updated_at).toBeInstanceOf(Date);
    expect(Object.keys(payload).sort()).toEqual(['password_hash', 'updated_at']);
  });

  it('updateUltimoLogin marca ultimo_login y updated_at con la fecha actual', async () => {
    update.mockResolvedValueOnce(undefined);

    await repo.updateUltimoLogin(12);

    const [id, payload] = update.mock.calls[0] as [
      number,
      { ultimo_login: Date; updated_at: Date },
    ];
    expect(id).toBe(12);
    expect(payload.ultimo_login).toBeInstanceOf(Date);
    expect(payload.updated_at).toBeInstanceOf(Date);
    expect(Object.keys(payload).sort()).toEqual(['ultimo_login', 'updated_at']);
  });
});
