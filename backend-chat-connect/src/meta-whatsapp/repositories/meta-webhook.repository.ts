import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { leerMetaEnv } from '../config/meta-env.js';
import { MetaCanalRepository } from './meta-canal.repository.js';

/** Comparación en tiempo constante, sin filtrar el largo del secreto. */
function iguales(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Receptor de webhooks de WhatsApp (Meta Cloud API).
 * - GET: handshake de verificación con META_WEBHOOK_VERIFY_TOKEN.
 * - POST: solo se procesa si la firma HMAC-SHA256 del cuerpo en bruto coincide con META_APP_SECRET.
 * Efecto: anota en `canal.configuracion` la actividad recibida y el estado de entrega del mensaje de prueba.
 */
@Injectable()
export class MetaWebhookRepository {
  constructor(private readonly canales: MetaCanalRepository) {}

  /** Devuelve el `hub.challenge` si el modo y el token son correctos; si no, 403. */
  verificarSuscripcion(modo?: string, token?: string, desafio?: string): string {
    const esperado = leerMetaEnv().webhookVerifyToken;
    if (!esperado) {
      throw new ForbiddenException('Falta META_WEBHOOK_VERIFY_TOKEN en el .env del backend');
    }
    if (modo !== 'subscribe' || !token || !desafio || !iguales(token, esperado)) {
      throw new ForbiddenException('Verificación de webhook rechazada');
    }
    return desafio;
  }

  /** Valida `X-Hub-Signature-256: sha256=<hex>` contra el cuerpo exacto recibido. Falla cerrado. */
  firmaValida(cuerpoBruto: Buffer | string | undefined, cabecera?: string): boolean {
    const secreto = leerMetaEnv().appSecret;
    if (!secreto || !cuerpoBruto || !cabecera?.startsWith('sha256=')) return false;
    const esperada = createHmac('sha256', secreto).update(cuerpoBruto).digest('hex');
    const recibida = cabecera.slice('sha256='.length);
    return recibida.length === esperada.length && iguales(recibida, esperada);
  }

  /** Procesa un payload ya autenticado. Los números desconocidos se ignoran en silencio. */
  async procesar(payload: any): Promise<{ procesados: number }> {
    if (payload?.object !== 'whatsapp_business_account') return { procesados: 0 };
    let procesados = 0;

    for (const entrada of Array.isArray(payload.entry) ? payload.entry : []) {
      for (const cambio of Array.isArray(entrada?.changes) ? entrada.changes : []) {
        if (cambio?.field !== 'messages') continue;
        const valor = cambio.value ?? {};
        const phoneNumberId = valor.metadata?.phone_number_id;
        const canal = phoneNumberId ? await this.canales.obtenerPorPhoneNumberId(String(phoneNumberId)) : null;
        if (!canal) continue;

        const estados: any[] = Array.isArray(valor.statuses) ? valor.statuses : [];
        const ahora = new Date().toISOString();
        const parche: Record<string, unknown> = {
          ultimo_webhook: {
            at: ahora,
            mensajes: Array.isArray(valor.messages) ? valor.messages.length : 0,
            estados: estados.length,
          },
        };

        // Seguimiento de entrega del mensaje de prueba (sent → delivered → read / failed).
        const prueba = canal.configuracion?.ultima_prueba;
        const estadoPrueba = prueba?.wamid ? estados.find((e) => e?.id === prueba.wamid) : undefined;
        if (estadoPrueba) {
          parche.ultima_prueba = {
            ...prueba,
            estado: estadoPrueba.status,
            estado_at: ahora,
            error: estadoPrueba.errors?.[0]?.title ?? undefined,
          };
        }
        await this.canales.anotar(canal, parche);
        procesados += 1;
      }
    }
    return { procesados };
  }
}
