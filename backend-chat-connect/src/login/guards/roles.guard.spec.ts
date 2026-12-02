import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { PermitirAsesor, SoloAdmin, SoloAdminEscritura } from '../decorators/roles.decorator.js';
import { RolesGuard } from './roles.guard.js';

// Los decoradores se aplican como funciones: el transformador de Vitest de este entorno no compila la sintaxis @.
class Abierto { crear() {} }
class SoloAdminCtrl { leer() {} }
class Escritura { leer() {} crear() {} responder() {} }

SoloAdmin()(SoloAdminCtrl);
SoloAdminEscritura()(Escritura);
PermitirAsesor()(Escritura.prototype, 'responder', Object.getOwnPropertyDescriptor(Escritura.prototype, 'responder')!);

const guard = new RolesGuard(new Reflector());
const contexto = (clase: any, metodo: string, req: object) =>
  ({
    getHandler: () => clase.prototype[metodo],
    getClass: () => clase,
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;
const pedir = (clase: any, metodo: string, http: string, rol?: string) =>
  guard.canActivate(contexto(clase, metodo, { method: http, user: rol === undefined ? undefined : { rol } }));

describe('RolesGuard (RNF-05)', () => {
  it('sin política declarada deja pasar a cualquier usuario autenticado', () => {
    expect(pedir(Abierto, 'crear', 'POST', 'asesor')).toBe(true);
  });

  it.each(['administrador', 'Administrador', 'ADMIN', 'usuario'])('el rol %s es administrador (incluye valores históricos)', (rol) => {
    expect(pedir(SoloAdminCtrl, 'leer', 'GET', rol)).toBe(true);
    expect(pedir(Escritura, 'crear', 'POST', rol)).toBe(true);
  });

  it('@SoloAdmin bloquea al asesor también en lectura, con código ROLE_FORBIDDEN y 403 (nunca 401)', () => {
    let error: ForbiddenException | undefined;
    try { pedir(SoloAdminCtrl, 'leer', 'GET', 'asesor'); } catch (e) { error = e as ForbiddenException; }
    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error?.getStatus()).toBe(403);
    expect(error?.getResponse()).toMatchObject({ code: 'ROLE_FORBIDDEN' });
  });

  it('@SoloAdminEscritura deja leer al asesor pero bloquea crear/editar/borrar', () => {
    expect(pedir(Escritura, 'leer', 'GET', 'asesor')).toBe(true);
    expect(() => pedir(Escritura, 'crear', 'POST', 'asesor')).toThrow(ForbiddenException);
    for (const metodo of ['PUT', 'PATCH', 'DELETE']) {
      expect(() => pedir(Escritura, 'crear', metodo, 'asesor')).toThrow(ForbiddenException);
    }
  });

  it('@PermitirAsesor exceptúa una ruta concreta (p. ej. responder en el chat)', () => {
    expect(pedir(Escritura, 'responder', 'POST', 'asesor')).toBe(true);
  });

  it.each([[undefined], [''], ['invitado'], ['soporte']])('un rol desconocido o ausente (%s) NO es administrador', (rol) => {
    expect(() => pedir(SoloAdminCtrl, 'leer', 'GET', rol)).toThrow(ForbiddenException);
    expect(() => pedir(Escritura, 'crear', 'POST', rol)).toThrow(ForbiddenException);
  });
});
