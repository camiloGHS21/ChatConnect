import { Injectable } from '@nestjs/common';
import { leerMetaEnv, variablesFaltantes } from '../config/meta-env.js';
import {
  debugToken,
  fetchApp,
  fetchWaba,
  fetchWabaPhoneNumbers,
  fetchWabaSubscribedApps,
} from './meta-graph.helper.js';

export interface ChequeoMeta {
  id: string;
  ok: boolean;
  detalle: string;
}

const PERMISOS_REQUERIDOS = ['whatsapp_business_management', 'whatsapp_business_messaging'];

/**
 * Comprueba que META_APP_ID, META_APP_SECRET, el token y META_WABA_ID "cuadren" entre sí
 * contra Meta, sin modificar nada. Nunca lanza por un fallo de Meta: lo reporta en `ok`.
 */
@Injectable()
export class MetaDiagnosticoRepository {
  async ejecutar(params: { token?: string; wabaId?: string }) {
    const env = leerMetaEnv();
    const { apiVersion, appId, appSecret } = env;
    const wabaId = params.wabaId || env.wabaId;
    const token = params.token || env.permanentToken;
    const chequeos: ChequeoMeta[] = [];

    const faltantes = variablesFaltantes(env);
    chequeos.push({
      id: 'variables_env',
      ok: faltantes.length === 0,
      detalle: faltantes.length ? `Faltan en .env: ${faltantes.join(', ')}` : `Completas (Graph API ${apiVersion})`,
    });

    if (appId && appSecret) {
      chequeos.push(
        await this.chequear('app', async () => {
          const app = await fetchApp({ appId, appSecret, apiVersion });
          return `App "${app.name ?? appId}" reconoce el par META_APP_ID/META_APP_SECRET`;
        }),
      );
    }

    if (token && appId && appSecret) {
      chequeos.push(
        await this.chequear('token', async () => {
          const info = await debugToken({ inputToken: token, appId, appSecret, apiVersion });
          if (!info.is_valid) throw new Error(info.error?.message || 'El token no es válido o fue revocado');
          if (info.app_id && info.app_id !== appId) throw new Error('El token pertenece a otra app de Meta');
          const faltan = PERMISOS_REQUERIDOS.filter((p) => !info.scopes?.includes(p));
          if (faltan.length) throw new Error(`Al token le faltan permisos: ${faltan.join(', ')}`);
          const vence = info.expires_at ? new Date(info.expires_at * 1000).toISOString() : 'no vence';
          return `Token válido (${info.type ?? 'desconocido'}), ${vence}`;
        }),
      );
    }

    if (token && wabaId) {
      chequeos.push(
        await this.chequear('waba', async () => {
          const waba = await fetchWaba({ wabaId, accessToken: token, apiVersion });
          return `WABA "${waba.name ?? wabaId}" accesible (revisión: ${waba.account_review_status ?? 'n/d'})`;
        }),
        await this.chequear('numeros', async () => {
          const numeros = await fetchWabaPhoneNumbers({ wabaId, accessToken: token, apiVersion });
          if (!numeros.length) throw new Error('El WABA no tiene números de teléfono');
          return numeros.map((n) => `${n.display_phone_number ?? n.id} [${n.code_verification_status ?? 'n/d'}]`).join(', ');
        }),
        await this.chequear('webhooks', async () => {
          const apps = await fetchWabaSubscribedApps({ wabaId, accessToken: token, apiVersion });
          const suscrita = appId ? apps.some((a) => a.id === appId) : apps.length > 0;
          if (!suscrita) throw new Error('La app no está suscrita a los webhooks del WABA');
          return `App suscrita a los webhooks (${apps.length} app(s) en el WABA)`;
        }),
      );
    }

    return { ok: chequeos.every((c) => c.ok), api_version: apiVersion, waba_id: wabaId || null, chequeos };
  }

  private async chequear(id: string, fn: () => Promise<string>): Promise<ChequeoMeta> {
    try {
      return { id, ok: true, detalle: await fn() };
    } catch (error) {
      return { id, ok: false, detalle: error instanceof Error ? error.message : 'Error desconocido' };
    }
  }
}
