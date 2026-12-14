import { CanActivate, ExecutionContext, HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SIN_LICENCIA_KEY } from '../decorators/sin-licencia.decorator.js';
import { LicenciaRepository, type EstadoLicencia } from '../repositories/licencia.repository.js';

/** Se evalúa después del JWT: con la licencia vencida la empresa no usa la API. */
@Injectable()
export class LicenciaGuard implements CanActivate {
  private readonly logger = new Logger(LicenciaGuard.name);

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(LicenciaRepository) private readonly licencias: LicenciaRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<any>();
    const libre = this.reflector.getAllAndOverride<boolean>(SIN_LICENCIA_KEY, [context.getHandler(), context.getClass()]);
    if (!req.user || libre) return true;

    let estado: EstadoLicencia;
    try {
      estado = await this.licencias.estado(req.user.empresa_id);
    } catch (error: any) {
      // Un fallo al leer la licencia no debe tumbar la tienda.
      this.logger.error(`No se pudo comprobar la licencia: ${error?.message}`);
      return true;
    }
    if (estado.activa) return true;
    throw new HttpException({ error: 'La licencia venció. Renuévala para seguir usando el sistema.', code: 'LICENSE_EXPIRED' }, 402);
  }
}
