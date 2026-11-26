import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import type { Repository } from 'typeorm';
import { EmpresaModel, UsuarioModel } from '../login/models/login.model.js';
import { SeedService } from './seed.service.js';

describe('SeedService — idempotence and safe bootstrap using repository doubles', () => {
  const userRepo = { findOne: vi.fn(), create: vi.fn(), save: vi.fn() };
  const companyRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
  };
  const existingUser = {
    id: 7,
    email: 'seed@example.test',
    nombre: 'Seed',
    apellido: 'Test',
    empresa_id: 8,
    rol: 'administrador',
    password_hash: 'must-not-be-returned',
  };
  let seed: SeedService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('DEFAULT_USER_EMAIL', 'seed@example.test');
    vi.stubEnv('DEFAULT_USER_PASSWORD', 'seed-only-password');
    vi.stubEnv('DEFAULT_USER_NAME', 'Seed');
    vi.stubEnv('DEFAULT_USER_LASTNAME', 'Test');
    vi.stubEnv('DEFAULT_USER_ROLE', 'administrador');
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    companyRepo.findOne.mockResolvedValue({
      id: 8,
      nombre_comercial: 'Empresa de prueba',
    });
    userRepo.findOne.mockResolvedValue(existingUser);
    companyRepo.create.mockImplementation((value) => value);
    companyRepo.save.mockImplementation(async (value) => ({ id: 9, ...value }));
    userRepo.create.mockImplementation((value) => value);
    userRepo.save.mockImplementation(async (value) => ({ id: 7, ...value }));
    seed = new SeedService(
      userRepo as unknown as Repository<UsuarioModel>,
      companyRepo as unknown as Repository<EmpresaModel>,
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('does not recreate existing users and excludes the password from its result', async () => {
    const result = await seed.seed();
    expect(result).toEqual({
      created: false,
      user: {
        id: 7,
        email: 'seed@example.test',
        nombre: 'Seed',
        apellido: 'Test',
        empresa_id: 8,
        rol: 'administrador',
      },
    });
    expect(companyRepo.findOne).toHaveBeenCalledExactlyOnceWith({
      where: { id: 1 },
    });
    const condition = userRepo.findOne.mock.calls[0][0].where.email;
    expect(condition.type).toBe('ilike');
    expect(condition.value).toBe('seed@example.test');
    expect(userRepo.save).not.toHaveBeenCalled();
    expect(companyRepo.save).not.toHaveBeenCalled();
  });

  it('reuses its cached result without querying again', async () => {
    const first = await seed.seed();
    expect(await seed.seed()).toBe(first);
    expect(userRepo.findOne).toHaveBeenCalledTimes(1);
    expect(companyRepo.findOne).toHaveBeenCalledTimes(1);
  });

  it('force=true bypasses the lifecycle cache', async () => {
    await seed.seed();
    await seed.seed(true);
    expect(userRepo.findOne).toHaveBeenCalledTimes(2);
    expect(companyRepo.findOne).toHaveBeenCalledTimes(2);
  });

  it('adopts an existing company rather than creating a duplicate', async () => {
    companyRepo.findOne.mockResolvedValue(null);
    companyRepo.find.mockResolvedValue([
      { id: 12, nombre_comercial: 'Existente' },
    ]);
    userRepo.findOne.mockResolvedValue(null);
    await seed.seed();
    expect(companyRepo.find).toHaveBeenCalledExactlyOnceWith({ take: 1 });
    expect(companyRepo.save).not.toHaveBeenCalled();
    expect(userRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ empresa_id: 12 }),
    );
  });

  it('creates a missing company and persists only a bcrypt hash for the new user', async () => {
    companyRepo.findOne.mockResolvedValue(null);
    companyRepo.find.mockResolvedValue([]);
    userRepo.findOne.mockResolvedValue(null);
    const result = await seed.seed();
    expect(companyRepo.save).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      created: true,
      user: { id: 7, empresa_id: 9 },
    });
    const saved = userRepo.save.mock.calls[0][0];
    expect(saved).toMatchObject({
      email: 'seed@example.test',
      empresa_id: 9,
      nombre: 'Seed',
      apellido: 'Test',
      rol: 'administrador',
      estado: 'activo',
    });
    expect(saved.password_hash).toMatch(/^\$2[aby]\$/);
    expect(
      await bcrypt.compare('seed-only-password', saved.password_hash),
    ).toBe(true);
    expect(result.user).not.toHaveProperty('password_hash');
    expect(await seed.seed()).toBe(result);
    expect(userRepo.save).toHaveBeenCalledTimes(1);
  });

  it('awaits the lifecycle hook and caches a successful result', async () => {
    await seed.onApplicationBootstrap();
    await seed.seed();
    expect(userRepo.findOne).toHaveBeenCalledTimes(1);
  });

  it('propagates direct seed failures without caching them', async () => {
    companyRepo.findOne.mockRejectedValueOnce(
      new Error('database unavailable'),
    );
    await expect(seed.seed()).rejects.toThrow('database unavailable');
    await expect(seed.seed()).resolves.toMatchObject({ created: false });
    expect(companyRepo.findOne).toHaveBeenCalledTimes(2);
  });

  it('logs and absorbs bootstrap failures while allowing a later retry', async () => {
    companyRepo.findOne.mockRejectedValueOnce(new Error('startup unavailable'));
    await expect(seed.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(Logger.prototype.error).toHaveBeenCalledWith(
      expect.stringContaining('startup unavailable'),
      expect.any(String),
    );
    await expect(seed.seed()).resolves.toMatchObject({ created: false });
  });

  it('does not report creation or cache success when saving the user fails', async () => {
    userRepo.findOne.mockResolvedValue(null);
    userRepo.save.mockRejectedValueOnce(new Error('write rejected'));
    await expect(seed.seed()).rejects.toThrow('write rejected');
    userRepo.findOne.mockResolvedValue(existingUser);
    await expect(seed.seed()).resolves.toMatchObject({ created: false });
    expect(userRepo.findOne).toHaveBeenCalledTimes(2);
  });
});
