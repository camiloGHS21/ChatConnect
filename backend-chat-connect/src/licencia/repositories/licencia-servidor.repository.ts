import { BadRequestException, HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { licenciaConfig } from '../licencia.config.js';

export interface Canje {
  redemptionId: string;
  codeId: string;
  terms: { dias?: number } | null;
}

/** Habla con el servidor de licencias (ValidLicence). La clave de la app nunca sale del backend. */
@Injectable()
export class LicenciaServidorRepository {
  private readonly logger = new Logger(LicenciaServidorRepository.name);

  async canjear(codigo: string, email: string, ip: string): Promise<Canje> {
    const res = await this.llamar('redeem', { code: codigo, email, clientIp: ip });
    if (res.status === 403) throw new BadRequestException({ error: 'El código de licencia no es válido, venció o ya se usó.' });
    if (res.status === 429) throw new HttpException({ error: 'Demasiados intentos. Espera unos minutos.' }, 429);
    const datos: any = res.ok ? await res.json().catch(() => null) : null;
    if (!datos?.redemptionId) throw this.sinServidor(`respuesta ${res.status}`);
    return datos;
  }

  /** Devuelve el uso del código cuando la renovación no se pudo guardar. */
  async liberar(redemptionId: string): Promise<void> {
    await this.llamar('release', { redemptionId }).catch(() => undefined);
  }

  private async llamar(ruta: string, cuerpo: Record<string, unknown>): Promise<Response> {
    const { servidor, clave, appId } = licenciaConfig();
    try {
      return await fetch(`${servidor}/api/v1/registration/${ruta}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-App-Key': clave },
        body: JSON.stringify({ appId, ...cuerpo }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error: any) {
      throw this.sinServidor(error?.message);
    }
  }

  private sinServidor(detalle: string): ServiceUnavailableException {
    this.logger.error(`No se pudo validar la licencia: ${detalle}`);
    return new ServiceUnavailableException({ error: 'No se pudo validar el código de licencia. Inténtalo más tarde.' });
  }
}
