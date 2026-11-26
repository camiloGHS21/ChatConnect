import { describe, beforeEach, it, expect, vi } from 'vitest';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { LoginController } from './login.controller.js';
import type { LoginRepository } from '../repositories/login.repository.js';
import type { UsuarioModel } from '../models/login.model.js';

const compareSpy = vi.spyOn(bcrypt, 'compare') as unknown as ReturnType<typeof vi.fn>;
const hashSpy = vi.spyOn(bcrypt, 'hash') as unknown as ReturnType<typeof vi.fn>;
const signSpy = vi.spyOn(jwt, 'sign') as unknown as ReturnType<typeof vi.fn>;

describe('LoginController', () => {
  const findByEmail = vi.fn();
  const updatePassword = vi.fn();
  const updateUltimoLogin = vi.fn();
  const repo = {
    findByEmail,
    updatePassword,
    updateUltimoLogin,
  } as unknown as LoginRepository;

  let controller: LoginController;

  const crearUsuario = (overrides: Partial<UsuarioModel> = {}): UsuarioModel =>
    ({
      id: 1,
      empresa_id: 2,
      nombre: 'Camilo',
      apellido: 'Grajales',
      email: 'camilo@correo.com',
      password_hash: '$2b$10$hashbcrypt',
      rol: 'administrador',
      estado: 'activo',
      empresa: {
        id: 2,
        nombre_comercial: 'Ferretería El Tornillo',
        razon_social: 'Ferretería El Tornillo SAS',
        whatsapp: '573001112233',
      },
      ...overrides,
    }) as unknown as UsuarioModel;

  beforeEach(() => {
    vi.resetAllMocks();
    process.env.JWT_SECRET = 'secreto-de-prueba';
    updateUltimoLogin.mockResolvedValue(undefined);
    controller = new LoginController(repo);
  });

  it('lanza un error al construirse si JWT_SECRET no está definido', () => {
    delete process.env.JWT_SECRET;
    expect(() => new LoginController(repo)).toThrow('JWT_SECRET');
  });

  it('login delega en findByEmail y retorna token, usuario y empresa', async () => {
    findByEmail.mockResolvedValue(crearUsuario());
    compareSpy.mockResolvedValue(true);
    signSpy.mockReturnValue('jwt-de-prueba');

    const res = await controller.login({ email: 'camilo@correo.com', password: 'clave' });

    expect(findByEmail).toHaveBeenCalledWith('camilo@correo.com');
    expect(compareSpy).toHaveBeenCalledWith('clave', '$2b$10$hashbcrypt');
    expect(updateUltimoLogin).toHaveBeenCalledWith(1);
    expect(res.token).toBe('jwt-de-prueba');
    expect(res.user).toEqual({
      id: 1,
      nombre: 'Camilo',
      apellido: 'Grajales',
      email: 'camilo@correo.com',
      empresa_id: 2,
      rol: 'administrador',
    });
    expect(res.empresa).toEqual({
      id: 2,
      nombre: 'Ferretería El Tornillo',
      razon_social: 'Ferretería El Tornillo SAS',
      whatsapp: '573001112233',
    });

    const payload = signSpy.mock.calls[0][0];
    expect(payload).toEqual({
      sub: 1,
      email: 'camilo@correo.com',
      empresa_id: 2,
      rol: 'administrador',
    });
    expect(signSpy.mock.calls[0][1]).toBe('secreto-de-prueba');
    expect(signSpy.mock.calls[0][2]).toEqual({ expiresIn: '24h' });
  });

  it('login lanza BadRequestException cuando faltan correo o contraseña', async () => {
    await expect(controller.login({ email: '', password: '' } as any)).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.login(undefined as any)).rejects.toThrow(BadRequestException);
    expect(findByEmail).not.toHaveBeenCalled();
  });

  it('login lanza UnauthorizedException cuando el usuario no existe', async () => {
    findByEmail.mockResolvedValue(null);

    await expect(
      controller.login({ email: 'nadie@correo.com', password: 'clave' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(updateUltimoLogin).not.toHaveBeenCalled();
  });

  it('login lanza UnauthorizedException cuando el usuario está inactivo', async () => {
    findByEmail.mockResolvedValue(crearUsuario({ estado: 'inactivo' }));

    await expect(
      controller.login({ email: 'camilo@correo.com', password: 'clave' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(compareSpy).not.toHaveBeenCalled();
  });

  it('login lanza UnauthorizedException cuando la contraseña Bcrypt no coincide', async () => {
    findByEmail.mockResolvedValue(crearUsuario());
    compareSpy.mockResolvedValue(false);

    await expect(
      controller.login({ email: 'camilo@correo.com', password: 'mala' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(updateUltimoLogin).not.toHaveBeenCalled();
  });

  it('login lanza UnauthorizedException con contraseña legada que no coincide', async () => {
    findByEmail.mockResolvedValue(crearUsuario({ password_hash: 'plano-viejo' }));

    await expect(
      controller.login({ email: 'camilo@correo.com', password: 'otra-clave' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('login migra una contraseña en texto plano a Bcrypt y actualiza el repositorio', async () => {
    findByEmail.mockResolvedValue(crearUsuario({ password_hash: 'secreta123' }));
    hashSpy.mockResolvedValue('hash-nuevo');
    updatePassword.mockResolvedValue(undefined);
    signSpy.mockReturnValue('jwt-migrado');

    const res = await controller.login({ email: 'camilo@correo.com', password: 'secreta123' });

    expect(hashSpy).toHaveBeenCalledWith('secreta123', 10);
    expect(updatePassword).toHaveBeenCalledWith(1, 'hash-nuevo');
    expect(compareSpy).not.toHaveBeenCalled();
    expect(res.token).toBe('jwt-migrado');
  });

  it('login aplica valores por defecto de rol, apellido y empresa', async () => {
    findByEmail.mockResolvedValue(
      crearUsuario({ rol: undefined as any, apellido: undefined, empresa: undefined }),
    );
    compareSpy.mockResolvedValue(true);
    signSpy.mockReturnValue('jwt-x');

    const res = await controller.login({ email: 'camilo@correo.com', password: 'clave' });

    expect(res.user.rol).toBe('usuario');
    expect(res.user.apellido).toBe('');
    expect(res.empresa).toEqual({ id: 2, nombre: 'Empresa', razon_social: undefined, whatsapp: undefined });
  });

  it('login usa el valor de JWT_EXPIRES_IN del entorno cuando está definido', async () => {
    process.env.JWT_EXPIRES_IN = '1h';
    controller = new LoginController(repo);
    findByEmail.mockResolvedValue(crearUsuario());
    compareSpy.mockResolvedValue(true);
    signSpy.mockReturnValue('jwt-x');

    await controller.login({ email: 'camilo@correo.com', password: 'clave' });

    expect(signSpy.mock.calls[0][2]).toEqual({ expiresIn: '1h' });
    delete process.env.JWT_EXPIRES_IN;
  });

  it('status retorna el health check del servicio', () => {
    const res = controller.status();

    expect(res.status).toBe('ok');
    expect(res.service).toBe('chatconnect-auth');
    expect(typeof res.timestamp).toBe('string');
  });

  it('getCsrfToken devuelve el token generado por la respuesta', () => {
    const reply = { generateCsrf: vi.fn(() => 'token-csrf') };

    expect(controller.getCsrfToken(reply)).toEqual({ csrfToken: 'token-csrf' });
    expect(reply.generateCsrf).toHaveBeenCalledTimes(1);
  });

  it('getCsrfToken devuelve null cuando la respuesta no expone generateCsrf', () => {
    expect(controller.getCsrfToken({})).toEqual({ csrfToken: null });
  });
});
