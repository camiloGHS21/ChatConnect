/**
 * Lectura centralizada de las variables META_* del `.env` del backend.
 *
 * Variables:
 *  - META_APP_ID                     ID de la app de Meta (Developers).
 *  - META_APP_SECRET                 Secreto de la app. SOLO backend: nunca se devuelve al cliente.
 *  - META_EMBEDDED_SIGNUP_CONFIG_ID  Configuración de Facebook Login for Business (Embedded Signup).
 *  - META_PERMANENT_TOKEN            Token permanente de usuario del sistema.
 *  - META_API_VERSION                Versión de Graph API (ej. v21.0).
 *  - META_WABA_ID                    WhatsApp Business Account por defecto.
 *  - META_BUSINESS_ID                Business Portfolio (opcional).
 *  - META_WEBHOOK_VERIFY_TOKEN       Texto que se pega en Meta (Webhooks) y que el GET de verificación debe devolver.
 */
export interface MetaEnv {
  appId: string;
  appSecret: string;
  embeddedSignupConfigId: string;
  permanentToken: string;
  apiVersion: string;
  wabaId: string;
  businessId: string;
  webhookVerifyToken: string;
}

const VERSION_POR_DEFECTO = 'v21.0';

function leer(nombre: string): string {
  return (process.env[nombre] ?? '').trim();
}

/** Normaliza "21.0" → "v21.0" y aplica la versión por defecto si falta. */
export function normalizarVersionApi(valor: string): string {
  const limpio = valor.trim();
  if (!limpio) return VERSION_POR_DEFECTO;
  return limpio.startsWith('v') ? limpio : `v${limpio}`;
}

/** Se lee en cada llamada (no al importar) para respetar cambios de entorno y pruebas. */
export function leerMetaEnv(): MetaEnv {
  return {
    appId: leer('META_APP_ID'),
    appSecret: leer('META_APP_SECRET'),
    embeddedSignupConfigId: leer('META_EMBEDDED_SIGNUP_CONFIG_ID'),
    permanentToken: leer('META_PERMANENT_TOKEN') || leer('META_SYSTEM_TOKEN') || leer('META_ACCESS_TOKEN'),
    apiVersion: normalizarVersionApi(leer('META_API_VERSION')),
    wabaId: leer('META_WABA_ID'),
    businessId: leer('META_BUSINESS_ID'),
    webhookVerifyToken: leer('META_WEBHOOK_VERIFY_TOKEN'),
  };
}

/** Qué variables obligatorias faltan, para mensajes claros (sin exponer valores). */
export function variablesFaltantes(env: MetaEnv): string[] {
  const requeridas: Array<[string, string]> = [
    ['META_APP_ID', env.appId],
    ['META_APP_SECRET', env.appSecret],
    ['META_EMBEDDED_SIGNUP_CONFIG_ID', env.embeddedSignupConfigId],
    ['META_PERMANENT_TOKEN', env.permanentToken],
    ['META_WABA_ID', env.wabaId],
    ['META_WEBHOOK_VERIFY_TOKEN', env.webhookVerifyToken],
  ];
  return requeridas.filter(([, valor]) => !valor).map(([nombre]) => nombre);
}
