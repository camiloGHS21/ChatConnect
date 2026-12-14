import { SetMetadata } from '@nestjs/common';

export const SIN_LICENCIA_KEY = 'chatconnect:sinLicencia';

/** Ruta que sigue disponible con la licencia vencida (consultarla y renovarla). */
export const SinLicencia = () => SetMetadata(SIN_LICENCIA_KEY, true);
