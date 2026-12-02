import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UsuarioRepository } from './usuario.repository.js';

// typeorm no carga sus decoradores bajo Vitest en este entorno; se aíslan entidad e inyección.
vi.mock('../models/usuario.model.js', () => ({ UsuarioModel: class {} }));
vi.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));
vi.mock('typeorm', () => ({ ILike: (v: string) => ({ like: v }), Repository: class {} }));

const usuario = (extra: object = {}) => ({
  id: 5, empresa_id: 7, nombre: 'Ana', apellido: 'Pérez', email: 'ana@x.co', password_hash: 'HASH',
  rol: 'asesor', estado: 'activo', ultimo_login: null, created_at: '2026-12-01', ...extra,
});

describe('UsuarioRepository', () => {
  const find = vi.fn();
  const findOne = vi.fn();
  const save = vi.fn(async (u: object) => u);
  const create = vi.fn((u: object) => ({ id: 99, ...u }));
  let repo: UsuarioRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    save.mockImplementation(async (u: object) => u);
    create.mockImplementation((u: object) => ({ id: 99, ...u }));
    repo = new UsuarioRepository({ find, findOne, save, create } as never);
  });

  it('lista solo la empresa indicada y nunca expone password_hash', async () => {
    find.mockResolvedValue([usuario()]);
    const lista = await repo.listar(7);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { empresa_id: 7 } }));
    expect(JSON.stringify(lista)).not.toContain('HASH');
    expect(lista[0]).toMatchObject({ id: 5, rol: 'asesor', estado: 'activo' });
  });

  it('muestra como administrador el rol histórico "usuario"', async () => {
    find.mockResolvedValue([usuario({ rol: 'usuario' }), usuario({ id: 6, rol: 'Administrador' })]);
    expect((await repo.listar(7)).map((u) => u.rol)).toEqual(['administrador', 'administrador']);
  });

  describe('crear', () => {
    const dto = { nombre: ' Luis ', email: ' LUIS@Tienda.co ', password: 'clave-segura-1', rol: 'Asesor' };

    it('crea un asesor activo en la empresa del token con contraseña bcrypt y correo normalizado', async () => {
      findOne.mockResolvedValue(null);
      const creado = await repo.crear(7, dto);
      const guardado = save.mock.calls[0][0] as any;
      expect(guardado).toMatchObject({ empresa_id: 7, nombre: 'Luis', email: 'luis@tienda.co', rol: 'asesor', estado: 'activo' });
      expect(guardado.password_hash).not.toContain('clave-segura-1');
      expect(await bcrypt.compare('clave-segura-1', guardado.password_hash)).toBe(true);
      expect(JSON.stringify(creado)).not.toContain('password');
    });

    it('rechaza un correo ya usado en cualquier empresa (el login identifica por correo)', async () => {
      findOne.mockResolvedValue(usuario({ empresa_id: 3 }));
      await expect(repo.crear(7, dto)).rejects.toThrow(ConflictException);
      expect(save).not.toHaveBeenCalled();
    });

    it.each([
      ['sin nombre', { nombre: ' ' }],
      ['correo inválido', { email: 'no-es-correo' }],
      ['contraseña corta', { password: '1234567' }],
      ['contraseña demasiado larga', { password: 'x'.repeat(73) }],
      ['rol inexistente', { rol: 'superadmin' }],
      ['sin rol', { rol: undefined }],
    ])('valida: %s', async (_c, cambio) => {
      findOne.mockResolvedValue(null);
      await expect(repo.crear(7, { ...dto, ...cambio } as never)).rejects.toThrow(BadRequestException);
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe('actualizar', () => {
    it('busca el usuario únicamente dentro de la empresa (aislamiento multitenant)', async () => {
      findOne.mockResolvedValue(null);
      await expect(repo.actualizar(7, 5, { nombre: 'X' }, 1)).rejects.toThrow(NotFoundException);
      expect(findOne).toHaveBeenCalledWith({ where: { id: 5, empresa_id: 7 } });
    });

    it('cambia rol, estado y restablece la contraseña con bcrypt', async () => {
      findOne.mockResolvedValue(usuario());
      const r = await repo.actualizar(7, 5, { rol: 'administrador', estado: 'inactivo', password: 'nueva-clave-99' }, 1);
      const guardado = save.mock.calls[0][0] as any;
      expect(r).toMatchObject({ rol: 'administrador', estado: 'inactivo' });
      expect(await bcrypt.compare('nueva-clave-99', guardado.password_hash)).toBe(true);
    });

    it('no permite cambiarse el propio rol ni desactivarse', async () => {
      findOne.mockResolvedValue(usuario({ id: 1, rol: 'administrador' }));
      await expect(repo.actualizar(7, 1, { estado: 'inactivo' }, 1)).rejects.toThrow(/propio rol/);
      await expect(repo.actualizar(7, 1, { rol: 'asesor' }, 1)).rejects.toThrow(/propio rol/);
      expect(save).not.toHaveBeenCalled();
    });

    it('no deja a la empresa sin administrador activo', async () => {
      findOne.mockResolvedValue(usuario({ id: 2, rol: 'administrador' }));
      find.mockResolvedValue([usuario({ id: 2, rol: 'administrador' }), usuario({ id: 3, rol: 'asesor' })]);
      await expect(repo.actualizar(7, 2, { rol: 'asesor' }, 1)).rejects.toThrow(/al menos un administrador/);
      await expect(repo.actualizar(7, 2, { estado: 'inactivo' }, 1)).rejects.toThrow(/al menos un administrador/);
      expect(save).not.toHaveBeenCalled();
    });

    it('permite degradar o desactivar a un administrador si queda otro activo', async () => {
      findOne.mockResolvedValue(usuario({ id: 2, rol: 'administrador' }));
      find.mockResolvedValue([usuario({ id: 2, rol: 'administrador' }), usuario({ id: 1, rol: 'Administrador' })]);
      await expect(repo.actualizar(7, 2, { rol: 'asesor' }, 1)).resolves.toMatchObject({ rol: 'asesor' });
    });

    it('rechaza estado y rol inválidos sin guardar', async () => {
      findOne.mockResolvedValue(usuario());
      await expect(repo.actualizar(7, 5, { estado: 'borrado' }, 1)).rejects.toThrow(BadRequestException);
      await expect(repo.actualizar(7, 5, { rol: 'dueño' }, 1)).rejects.toThrow(BadRequestException);
      await expect(repo.actualizar(7, 5, { password: 'corta' }, 1)).rejects.toThrow(BadRequestException);
      expect(save).not.toHaveBeenCalled();
    });
  });
});
