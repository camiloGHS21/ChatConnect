import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { MetaGraphError } from './meta-graph.helper.js';

/**
 * Traduce un error de Meta a una excepción HTTP de la API.
 *
 * IMPORTANTE: un 401/403 de Meta (token vencido, permisos) NUNCA se reenvía como 401,
 * porque el cliente web interpreta cualquier 401 como "sesión de ChatConnect expirada"
 * y cierra la sesión del usuario. Los errores 4xx de Meta salen como 400; los fallos de
 * red o 5xx de Meta, como 502.
 */
export function aExcepcionHttp(error: MetaGraphError) {
  const detalle = {
    error: error.message,
    meta_code: error.metaCode,
    meta_subcode: error.metaSubcode,
    fbtrace_id: error.traceId,
  };
  if (error.status === 0 || error.status >= 500) {
    return new BadGatewayException({ ...detalle, code: 'META_UNAVAILABLE' });
  }
  return new BadRequestException({ ...detalle, code: 'META_ERROR' });
}

/** Ejecuta una llamada a Meta convirtiendo MetaGraphError en excepciones HTTP. */
export async function llamarMeta<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof MetaGraphError) throw aExcepcionHttp(error);
    throw error;
  }
}
