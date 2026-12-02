import HttpClient from '@/helpers/httpClient';

const BASE = '/meta-whatsapp';

/**
 * Flujo de verificación de WhatsApp en Meta Cloud API.
 * La empresa la impone el backend desde el JWT; aquí no se envía `empresa_id`.
 */
const metaWhatsappService = {
  /** app_id, config_id y ruta del webhook (nunca secretos). */
  async config() {
    return (await HttpClient.get(`${BASE}/config`)).data;
  },
  async estado() {
    return (await HttpClient.get(`${BASE}/estado`)).data;
  },
  async diagnostico() {
    return (await HttpClient.get(`${BASE}/diagnostico`)).data;
  },
  /** Embedded Signup ({ code, phone_number_id, waba_id }) o vínculo con el token del servidor. */
  async vincular(datos = {}) {
    return (await HttpClient.post(`${BASE}/vincular`, datos)).data;
  },
  async solicitarCodigo({ code_method = 'SMS', language = 'es' } = {}) {
    return (await HttpClient.post(`${BASE}/solicitar-codigo`, { code_method, language })).data;
  },
  async verificarCodigo(code) {
    return (await HttpClient.post(`${BASE}/verificar-codigo`, { code })).data;
  },
  async registrar(pin) {
    return (await HttpClient.post(`${BASE}/registrar`, { pin })).data;
  },
  async suscribirWebhooks() {
    return (await HttpClient.post(`${BASE}/suscribir-webhooks`)).data;
  },
  async enviarPrueba({ to, tipo = 'template', texto } = {}) {
    return (await HttpClient.post(`${BASE}/mensaje-prueba`, { to, tipo, texto })).data;
  },
};

/** Mensaje legible de un error de la API (400 de Meta, 502, validaciones, red). */
export function mensajeDeError(error, porDefecto = 'No se pudo completar la operación con Meta.') {
  const data = error?.response?.data;
  const mensaje = data?.error || data?.message;
  if (Array.isArray(mensaje)) return mensaje.join(', ');
  if (typeof mensaje === 'string' && mensaje) return mensaje;
  return error?.message && !error?.response ? error.message : porDefecto;
}

export default metaWhatsappService;
