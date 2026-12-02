/**
 * Cliente HTTP de Meta Graph API (WhatsApp Business Cloud API).
 * Centraliza: Embedded Signup (OAuth), verificación OTP, registro con PIN,
 * suscripción de webhooks del WABA, mensaje de prueba y diagnóstico de credenciales.
 *
 * Reglas: el token viaja SIEMPRE en la cabecera Authorization (nunca en la URL, salvo
 * el intercambio OAuth que Meta exige por query) y jamás se incluye en mensajes de error.
 */

const GRAPH_URL = 'https://graph.facebook.com';
const TIMEOUT_MS = 20_000;

export interface MetaPhoneDetails {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  code_verification_status?: string;
  quality_rating?: string;
  platform_type?: string;
  name_status?: string;
  status?: string;
}

export interface MetaTokenInfo {
  is_valid?: boolean;
  app_id?: string;
  type?: string;
  expires_at?: number;
  data_access_expires_at?: number;
  scopes?: string[];
  granular_scopes?: Array<{ scope: string; target_ids?: string[] }>;
  error?: { message?: string; code?: number };
}

/** Error de Graph API con el detalle que Meta devolvió (sin credenciales). */
export class MetaGraphError extends Error {
  constructor(
    message: string,
    /** Estado HTTP de Meta; 0 si no hubo respuesta (red/timeout). */
    readonly status: number,
    readonly metaCode?: number,
    readonly metaSubcode?: number,
    readonly traceId?: string,
  ) {
    super(message);
    this.name = 'MetaGraphError';
  }
}

interface GraphRequest {
  path: string;
  apiVersion: string;
  method?: 'GET' | 'POST';
  /** Token Bearer. Omitir cuando las credenciales van por query (OAuth). */
  token?: string;
  query?: Record<string, string>;
  body?: unknown;
}

async function graphRequest<T = any>(req: GraphRequest): Promise<T> {
  const url = new URL(`${GRAPH_URL}/${req.apiVersion}/${req.path}`);
  for (const [clave, valor] of Object.entries(req.query ?? {})) url.searchParams.set(clave, valor);

  const headers: Record<string, string> = {};
  if (req.token) headers.Authorization = `Bearer ${req.token}`;
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: req.method ?? 'GET',
      headers,
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new MetaGraphError('No se pudo conectar con Meta Graph API (red o tiempo de espera agotado)', 0);
  }

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error;
    throw new MetaGraphError(
      e?.error_user_msg || e?.message || `Error HTTP ${res.status} de Meta Graph API`,
      res.status,
      e?.code,
      e?.error_subcode,
      e?.fbtrace_id,
    );
  }
  return data as T;
}

const CAMPOS_TELEFONO =
  'id,display_phone_number,verified_name,code_verification_status,quality_rating,platform_type,name_status,status';

/** Intercambia el código OAuth de Embedded Signup por un access token del cliente. */
export async function exchangeCodeForToken(params: {
  code: string;
  appId: string;
  appSecret: string;
  apiVersion: string;
}): Promise<string> {
  const data = await graphRequest({
    path: 'oauth/access_token',
    apiVersion: params.apiVersion,
    query: { client_id: params.appId, client_secret: params.appSecret, code: params.code },
  });
  if (!data?.access_token) {
    throw new MetaGraphError('Meta no devolvió un token de acceso válido al intercambiar el código', 502);
  }
  return String(data.access_token);
}

export function fetchPhoneNumberDetails(params: {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}): Promise<MetaPhoneDetails> {
  return graphRequest({
    path: params.phoneNumberId,
    apiVersion: params.apiVersion,
    token: params.accessToken,
    query: { fields: CAMPOS_TELEFONO },
  });
}

/** Números del WABA (útil cuando Embedded Signup solo devuelve waba_id). */
export async function fetchWabaPhoneNumbers(params: {
  wabaId: string;
  accessToken: string;
  apiVersion: string;
}): Promise<MetaPhoneDetails[]> {
  const data = await graphRequest({
    path: `${params.wabaId}/phone_numbers`,
    apiVersion: params.apiVersion,
    token: params.accessToken,
    query: { fields: CAMPOS_TELEFONO },
  });
  return Array.isArray(data?.data) ? data.data : [];
}

/** Paso 1: Meta envía el OTP de 6 dígitos por SMS o llamada de voz. */
export async function requestPhoneVerificationCode(params: {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
  codeMethod: 'SMS' | 'VOICE';
  language: string;
}): Promise<boolean> {
  const data = await graphRequest({
    path: `${params.phoneNumberId}/request_code`,
    apiVersion: params.apiVersion,
    method: 'POST',
    token: params.accessToken,
    body: { code_method: params.codeMethod, language: params.language },
  });
  return Boolean(data?.success);
}

/** Paso 2: valida el OTP de 6 dígitos recibido. */
export async function verifyPhoneCode(params: {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
  code: string;
}): Promise<boolean> {
  const data = await graphRequest({
    path: `${params.phoneNumberId}/verify_code`,
    apiVersion: params.apiVersion,
    method: 'POST',
    token: params.accessToken,
    body: { code: params.code },
  });
  return Boolean(data?.success);
}

/** Paso 3: registra el número en Cloud API con el PIN de verificación en dos pasos. */
export async function registerPhoneOnCloudApi(params: {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
  pin: string;
}): Promise<boolean> {
  const data = await graphRequest({
    path: `${params.phoneNumberId}/register`,
    apiVersion: params.apiVersion,
    method: 'POST',
    token: params.accessToken,
    body: { messaging_product: 'whatsapp', pin: params.pin },
  });
  return Boolean(data?.success);
}

/** Paso 4: suscribe la app a los webhooks del WABA. */
export async function subscribeAppToWaba(params: {
  wabaId: string;
  accessToken: string;
  apiVersion: string;
}): Promise<boolean> {
  const data = await graphRequest({
    path: `${params.wabaId}/subscribed_apps`,
    apiVersion: params.apiVersion,
    method: 'POST',
    token: params.accessToken,
  });
  return Boolean(data?.success);
}

/** Apps suscritas al WABA: sirve para confirmar que la suscripción quedó activa. */
export async function fetchWabaSubscribedApps(params: {
  wabaId: string;
  accessToken: string;
  apiVersion: string;
}): Promise<Array<{ id?: string; name?: string }>> {
  const data = await graphRequest({
    path: `${params.wabaId}/subscribed_apps`,
    apiVersion: params.apiVersion,
    token: params.accessToken,
  });
  const lista: any[] = Array.isArray(data?.data) ? data.data : [];
  return lista.map((item) => item?.whatsapp_business_api_data ?? item);
}

/** Paso 5: mensaje de prueba (plantilla hello_world o texto libre). */
export async function sendTestWhatsAppMessage(params: {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
  to: string;
  tipo: 'template' | 'text';
  texto?: string;
}): Promise<{ wamid: string | null; raw: any }> {
  const base = { messaging_product: 'whatsapp', to: params.to };
  const payload =
    params.tipo === 'text'
      ? {
          ...base,
          recipient_type: 'individual',
          type: 'text',
          text: {
            body:
              params.texto?.trim() ||
              'Hola, este es un mensaje de prueba desde ChatConnect conectado a Meta Cloud API.',
          },
        }
      : { ...base, type: 'template', template: { name: 'hello_world', language: { code: 'en_US' } } };

  const data = await graphRequest({
    path: `${params.phoneNumberId}/messages`,
    apiVersion: params.apiVersion,
    method: 'POST',
    token: params.accessToken,
    body: payload,
  });
  return { wamid: data?.messages?.[0]?.id || null, raw: data };
}

/** Diagnóstico: valida que META_APP_ID + META_APP_SECRET sean un par correcto. */
export function fetchApp(params: { appId: string; appSecret: string; apiVersion: string }) {
  return graphRequest<{ id?: string; name?: string }>({
    path: params.appId,
    apiVersion: params.apiVersion,
    token: `${params.appId}|${params.appSecret}`,
    query: { fields: 'id,name' },
  });
}

/** Diagnóstico: valida vigencia, app y permisos de un token (debug_token). */
export async function debugToken(params: {
  inputToken: string;
  appId: string;
  appSecret: string;
  apiVersion: string;
}): Promise<MetaTokenInfo> {
  const data = await graphRequest({
    path: 'debug_token',
    apiVersion: params.apiVersion,
    token: `${params.appId}|${params.appSecret}`,
    query: { input_token: params.inputToken },
  });
  return data?.data ?? {};
}

/** Diagnóstico: el token puede leer el WABA configurado. */
export function fetchWaba(params: { wabaId: string; accessToken: string; apiVersion: string }) {
  return graphRequest<{ id?: string; name?: string; currency?: string; account_review_status?: string }>({
    path: params.wabaId,
    apiVersion: params.apiVersion,
    token: params.accessToken,
    query: { fields: 'id,name,currency,account_review_status' },
  });
}
