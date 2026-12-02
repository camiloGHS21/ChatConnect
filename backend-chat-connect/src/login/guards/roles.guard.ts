import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMITIR_ASESOR_KEY, POLITICA_ROL_KEY } from '../decorators/roles.decorator.js';
import { esRolAdmin } from '../roles.js';

const METODOS_DE_LECTURA = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * GUARDIÁN GLOBAL DE ROLES (se evalúa después de JwtAuthGuard, que deja `request.user`).
 * Sin política declarada, la ruta queda abierta a cualquier usuario autenticado.
 * El rol sale siempre del JWT firmado, nunca de la petición.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  // @Inject explícito: no depende de emitDecoratorMetadata (p. ej. en Vitest).
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const objetivos = [context.getHandler(), context.getClass()];
    const politica = this.reflector.getAllAndOverride<string | undefined>(POLITICA_ROL_KEY, objetivos);
    if (!politica) return true;
    if (this.reflector.get<boolean | undefined>(PERMITIR_ASESOR_KEY, context.getHandler())) return true;

    const req = context.switchToHttp().getRequest<any>();
    const metodo = String(req.method ?? '').toUpperCase();
    if (politica === 'admin-escritura' && METODOS_DE_LECTURA.has(metodo)) return true;
    if (esRolAdmin(req.user?.rol)) return true;

    throw new ForbiddenException({
      error: 'Tu rol no tiene permiso para esta acción. Solicítala a un administrador.',
      code: 'ROLE_FORBIDDEN',
    });
  }
}
