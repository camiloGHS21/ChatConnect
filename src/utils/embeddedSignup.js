/**
 * Embedded Signup de WhatsApp (Facebook Login for Business).
 *
 * El resultado llega en dos partes que pueden llegar en cualquier orden:
 *  1. FB.login → `authResponse.code` (se canjea por token en el backend con META_APP_SECRET).
 *  2. Un `postMessage` de facebook.com `WA_EMBEDDED_SIGNUP` con phone_number_id y waba_id.
 * Si la segunda no llega, se envía solo el code: el backend resuelve el número desde el WABA.
 */

const ORIGEN_FACEBOOK = /^https:\/\/([a-z0-9-]+\.)*facebook\.com$/;
const URL_SDK = 'https://connect.facebook.net/es_LA/sdk.js';
const ESPERA_SDK_MS = 15_000;
const ESPERA_SESION_MS = 8_000;

/** Interpreta un mensaje de ventana. Devuelve null si no es de Meta ni de Embedded Signup. */
export function interpretarMensajeSignup(evento) {
  if (!evento || !ORIGEN_FACEBOOK.test(String(evento.origin ?? ''))) return null;
  let data = evento.data;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (data?.type !== 'WA_EMBEDDED_SIGNUP') return null;

  const detalle = data.data ?? {};
  if (String(data.event ?? '').startsWith('FINISH')) {
    return {
      tipo: 'FINISH',
      datos: {
        phone_number_id: detalle.phone_number_id,
        waba_id: detalle.waba_id,
        business_account_id: detalle.business_id,
      },
    };
  }
  if (data.event === 'CANCEL') return { tipo: 'CANCEL', mensaje: 'Cancelaste el registro de WhatsApp antes de terminar.' };
  if (data.event === 'ERROR') {
    return { tipo: 'ERROR', mensaje: detalle.error_message || 'Meta reportó un error durante el registro.' };
  }
  return null;
}

/** Carga el SDK de Facebook una sola vez y lo inicializa con la app indicada. */
export function cargarSdkFacebook({ appId, apiVersion, win = window }) {
  if (!appId) return Promise.reject(new Error('Falta META_APP_ID en el servidor.'));
  const iniciar = () => {
    if (win.__fbAppIniciada !== appId) {
      win.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version: apiVersion });
      win.__fbAppIniciada = appId;
    }
    return win.FB;
  };
  if (win.FB) return Promise.resolve(iniciar());

  return new Promise((resolve, reject) => {
    const temporizador = setTimeout(
      () => reject(new Error('No se pudo cargar el SDK de Facebook (revisa tu conexión o el bloqueador de anuncios).')),
      ESPERA_SDK_MS,
    );
    win.fbAsyncInit = () => {
      clearTimeout(temporizador);
      resolve(iniciar());
    };
    const script = win.document.createElement('script');
    script.id = 'facebook-jssdk';
    script.src = URL_SDK;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => {
      clearTimeout(temporizador);
      reject(new Error('No se pudo descargar el SDK de Facebook.'));
    };
    win.document.body.appendChild(script);
  });
}

/**
 * Abre el flujo de Embedded Signup y resuelve con { code, phone_number_id?, waba_id?, business_account_id? }.
 * Requiere que el SDK ya esté cargado (`cargarSdkFacebook`).
 */
export function lanzarEmbeddedSignup({ configId, win = window, esperaSesionMs = ESPERA_SESION_MS }) {
  if (!configId) return Promise.reject(new Error('Falta META_EMBEDDED_SIGNUP_CONFIG_ID en el servidor.'));

  return new Promise((resolve, reject) => {
    let code = null;
    let sesion = null;
    let terminado = false;
    let temporizador = null;

    const cerrar = (accion, valor) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(temporizador);
      win.removeEventListener('message', alMensaje);
      accion(valor);
    };
    const resolverSiCompleto = () => {
      if (code && sesion) cerrar(resolve, { code, ...sesion });
    };
    function alMensaje(evento) {
      const mensaje = interpretarMensajeSignup(evento);
      if (!mensaje) return;
      if (mensaje.tipo === 'FINISH') {
        sesion = mensaje.datos;
        resolverSiCompleto();
      } else {
        cerrar(reject, new Error(mensaje.mensaje));
      }
    }

    win.addEventListener('message', alMensaje);
    win.FB.login(
      (respuesta) => {
        code = respuesta?.authResponse?.code ?? null;
        if (!code) return cerrar(reject, new Error('No se completó el inicio de sesión con Facebook.'));
        if (sesion) return resolverSiCompleto();
        temporizador = setTimeout(() => cerrar(resolve, { code }), esperaSesionMs);
      },
      {
        config_id: configId,
        response_type: 'code',
        override_default_response_type: true,
        extras: { setup: {}, featureType: '', sessionInfoVersion: '3' },
      },
    );
  });
}
