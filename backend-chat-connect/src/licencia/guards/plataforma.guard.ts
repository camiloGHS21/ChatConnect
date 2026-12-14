import { CanActivate, ExecutionContext, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';

const huella = (valor: string) => createHash('sha256').update(valor).digest();

/** Solo el panel de licencias, con `PLATAFORMA_CLAVE` (mínimo 32 caracteres). Sin clave no existe. */
@Injectable()
export class PlataformaGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const clave = process.env.PLATAFORMA_CLAVE || '';
    if (clave.length < 32) throw new NotFoundException();
    const recibida = context.switchToHttp().getRequest<any>().headers?.['x-plataforma-clave'];
    if (typeof recibida !== 'string' || !timingSafeEqual(huella(recibida), huella(clave))) {
      throw new UnauthorizedException({ error: 'Clave de plataforma no válida.' });
    }
    return true;
  }
}
