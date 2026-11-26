import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

/** Datos del usuario autenticado que viajan firmados en el JWT. */
export interface UsuarioAutenticado {
  sub: number;
  email: string;
  empresa_id: number;
  rol: string;
}

/**
 * ============================================================================
 * GUARDIÁN GLOBAL DE AUTENTICACIÓN Y TENANT: JwtAuthGuard
 * ============================================================================
 * 1. Exige `Authorization: Bearer <jwt>` firmado con `JWT_SECRET` (HS256) en
 *    toda ruta que no esté marcada con @Public().
 * 2. Deja el usuario verificado en `request.user`.
 * 3. Aislamiento multitenant: la empresa sale SIEMPRE del token. Se sobrescribe
 *    `?empresa_id` y, si el cuerpo lo trae, `body.empresa_id`, de modo que
 *    ningún controlador pueda operar sobre otra empresa aunque el cliente lo pida.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  // @Inject explícito: no depende de emitDecoratorMetadata (p. ej. en Vitest).
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const esPublica = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (esPublica) return true;

    const req = context.switchToHttp().getRequest<any>();
    const usuario = this.verificarToken(req.headers?.authorization);
    req.user = usuario;
    this.forzarEmpresa(req, usuario.empresa_id);
    return true;
  }

  private verificarToken(cabecera: unknown): UsuarioAutenticado {
    const secreto = process.env.JWT_SECRET;
    const [esquema, token] = typeof cabecera === 'string' ? cabecera.split(' ') : [];
    if (!secreto || esquema !== 'Bearer' || !token) {
      throw this.noAutorizado('Debes iniciar sesión para continuar');
    }

    let payload: jwt.JwtPayload | string;
    try {
      payload = jwt.verify(token, secreto, { algorithms: ['HS256'] });
    } catch {
      throw this.noAutorizado('La sesión expiró o no es válida. Inicia sesión de nuevo');
    }

    const empresaId = Number(typeof payload === 'object' ? payload.empresa_id : NaN);
    if (typeof payload !== 'object' || !Number.isInteger(empresaId) || empresaId <= 0) {
      throw this.noAutorizado('La sesión no tiene una empresa válida');
    }

    return {
      sub: Number(payload.sub),
      email: String(payload.email ?? ''),
      empresa_id: empresaId,
      rol: String(payload.rol ?? 'usuario'),
    };
  }

  private forzarEmpresa(req: any, empresaId: number): void {
    req.query = { ...(req.query ?? {}), empresa_id: String(empresaId) };
    const body = req.body;
    if (body && typeof body === 'object' && !Array.isArray(body) && 'empresa_id' in body) {
      body.empresa_id = empresaId;
    }
  }

  private noAutorizado(mensaje: string): UnauthorizedException {
    return new UnauthorizedException({ error: mensaje, code: 'AUTH_REQUIRED' });
  }
}
