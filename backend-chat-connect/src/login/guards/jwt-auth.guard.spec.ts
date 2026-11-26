import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { IS_PUBLIC_KEY, Public } from '../decorators/public.decorator.js';

const SECRETO = 'secreto-de-prueba-jwt-guard-unitario';

function firmar(payload: object, opciones: jwt.SignOptions = {}, secreto = SECRETO) {
  return jwt.sign(payload, secreto, { expiresIn: '1h', ...opciones });
}

function contexto(req: any, publica = false): ExecutionContext {
  class Ctrl {}
  const handler = () => undefined;
  if (publica) Reflect.defineMetadata(IS_PUBLIC_KEY, true, handler);
  return {
    getHandler: () => handler,
    getClass: () => Ctrl,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function errorDe(fn: () => unknown): UnauthorizedException {
  try {
    fn();
  } catch (error) {
    return error as UnauthorizedException;
  }
  throw new Error('Se esperaba UnauthorizedException');
}

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;

  beforeEach(() => {
    vi.stubEnv('JWT_SECRET', SECRETO);
    guard = new JwtAuthGuard(new Reflector());
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('deja pasar rutas @Public() sin token y sin tocar la petición', () => {
    const req = { headers: {}, query: { empresa_id: '9' } };
    expect(guard.canActivate(contexto(req, true))).toBe(true);
    expect(req.query.empresa_id).toBe('9');
    expect((req as any).user).toBeUndefined();
  });

  it('respeta @Public() declarado a nivel de clase', () => {
    class Publico {}
    Public()(Publico);
    const ctx = {
      getHandler: () => () => undefined,
      getClass: () => Publico,
      switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
    } as unknown as ExecutionContext;
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it.each([
    ['sin cabecera', undefined],
    ['esquema distinto de Bearer', `Basic ${firmar({ empresa_id: 4 })}`],
    ['Bearer sin token', 'Bearer'],
    ['token mal formado', 'Bearer no-es-un-jwt'],
    ['firma con otro secreto', `Bearer ${firmar({ empresa_id: 4 }, {}, 'otro-secreto')}`],
    ['token vencido', `Bearer ${firmar({ empresa_id: 4 }, { expiresIn: -10 })}`],
    ['algoritmo none', `Bearer ${jwt.sign({ empresa_id: 4 }, '', { algorithm: 'none' })}`],
    ['sin empresa_id', `Bearer ${firmar({ sub: 1 })}`],
    ['empresa_id no entero', `Bearer ${firmar({ empresa_id: 'abc' })}`],
    ['empresa_id cero', `Bearer ${firmar({ empresa_id: 0 })}`],
  ])('rechaza con 401 (%s)', (_caso, authorization) => {
    const req = { headers: { authorization }, query: { empresa_id: '9' } };
    const error = errorDe(() => guard.canActivate(contexto(req)));
    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(error.getResponse()).toMatchObject({ code: 'AUTH_REQUIRED' });
    expect(req.query.empresa_id).toBe('9');
  });

  it('rechaza si el servidor no tiene JWT_SECRET configurado', () => {
    const token = firmar({ empresa_id: 4 });
    vi.stubEnv('JWT_SECRET', '');
    const req = { headers: { authorization: `Bearer ${token}` } };
    expect(() => guard.canActivate(contexto(req))).toThrow(UnauthorizedException);
  });

  it('acepta un token válido y deja el usuario verificado en request.user', () => {
    const token = firmar({ sub: 7, email: 'ana@example.test', empresa_id: 4, rol: 'administrador' });
    const req: any = { headers: { authorization: `Bearer ${token}` }, query: {} };
    expect(guard.canActivate(contexto(req))).toBe(true);
    expect(req.user).toEqual({ sub: 7, email: 'ana@example.test', empresa_id: 4, rol: 'administrador' });
  });

  it('impone la empresa del token sobre ?empresa_id y conserva el resto del query', () => {
    const req: any = {
      headers: { authorization: `Bearer ${firmar({ sub: 7, empresa_id: 4 })}` },
      query: { empresa_id: '99', search: 'martillo' },
    };
    guard.canActivate(contexto(req));
    expect(req.query).toEqual({ empresa_id: '4', search: 'martillo' });
  });

  it('agrega ?empresa_id del token cuando el cliente no lo envía', () => {
    const req: any = { headers: { authorization: `Bearer ${firmar({ empresa_id: 4 })}` } };
    guard.canActivate(contexto(req));
    expect(req.query).toEqual({ empresa_id: '4' });
  });

  it('sobrescribe body.empresa_id solo cuando el cuerpo lo trae', () => {
    const auth = { authorization: `Bearer ${firmar({ empresa_id: 4 })}` };
    const conEmpresa: any = { headers: auth, body: { nombre: 'Tornillo', empresa_id: 99 } };
    const sinEmpresa: any = { headers: auth, body: { nombre: 'Tornillo' } };
    const lista: any = { headers: auth, body: [{ empresa_id: 99 }] };

    guard.canActivate(contexto(conEmpresa));
    guard.canActivate(contexto(sinEmpresa));
    guard.canActivate(contexto(lista));

    expect(conEmpresa.body).toEqual({ nombre: 'Tornillo', empresa_id: 4 });
    expect(sinEmpresa.body).toEqual({ nombre: 'Tornillo' });
    expect(lista.body).toEqual([{ empresa_id: 99 }]);
  });
});
