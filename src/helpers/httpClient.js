import axios from 'axios';
import { borrarSesion, leerSesion } from '@/helpers/sesion';

/** Aviso global cuando la API rechaza una petición por licencia vencida. */
export const EVENTO_LICENCIA_VENCIDA = 'chatconnect:licencia-vencida';

/** Ruta del inicio de sesión a la que se envía al usuario cuando su JWT ya no es válido. */
const RUTA_LOGIN = '/auth/sign-in';

/**
 * ============================================================================
 * CLIENTE HTTP (AXIOS) CON PROTECCIÓN CSRF Y JWT
 * ============================================================================
 * Instancia centralizada de Axios para realizar peticiones HTTP al backend.
 * - withCredentials: true permite el intercambio de cookies firmadas (_csrf) con el backend.
 * - baseURL: Dirección del servidor backend.
 * - timeout: Tiempo límite de espera (10 segundos).
 */
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
  timeout: 90000,
});

/** Token CSRF en memoria caché para evitar peticiones redundantes */
let cachedCsrfToken = null;

/**
 * Solicita un nuevo token CSRF al backend y asegura la recepción de la cookie `_csrf`.
 */
export async function getCsrfToken() {
  try {
    const res = await axios.get(
      `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/login/csrf-token`,
      { withCredentials: true }
    );
    cachedCsrfToken = res.data?.csrfToken;
    return cachedCsrfToken;
  } catch (error) {
    console.warn('No se pudo obtener el token CSRF:', error);
    return null;
  }
}

/**
 * ----------------------------------------------------------------------------
 * INTERCEPTOR DE PETICIONES (REQUEST INTERCEPTOR)
 * ----------------------------------------------------------------------------
 * 1. Para métodos mutables (POST, PUT, PATCH, DELETE), inyecta la cabecera `x-csrf-token`.
 * 2. Inyecta el token de sesión JWT en `Authorization: Bearer <token>` si el usuario está autenticado.
 */
apiClient.interceptors.request.use(async (config) => {
  const method = config.method?.toLowerCase() || 'get';
  const isMutatingMethod = ['post', 'put', 'patch', 'delete'].includes(method);

  // 1. Inyección de Token CSRF en peticiones mutables
  if (isMutatingMethod) {
    if (!cachedCsrfToken) {
      await getCsrfToken();
    }
    if (cachedCsrfToken) {
      config.headers['x-csrf-token'] = cachedCsrfToken;
    }
  }

  // 2. Inyección de Token JWT de sesión
  const session = leerSesion();
  if (session?.token) {
    config.headers.Authorization = `Bearer ${session.token}`;
  }

  return config;
});

/**
 * Cierra la sesión local y envía al login cuando la API rechaza el JWT
 * (ausente, vencido o inválido). Se excluyen las rutas `/login`, donde un 401
 * significa credenciales incorrectas y el formulario debe mostrar el error.
 */
function manejarSesionVencida(error) {
  const url = error.config?.url || '';
  if (error.response?.status !== 401 || /^\/?login(\/|\?|$)/.test(url)) return;
  borrarSesion();
  if (typeof window === 'undefined' || window.location.pathname.startsWith(RUTA_LOGIN)) return;
  const destino = `${window.location.pathname}${window.location.search}`;
  window.location.assign(`${RUTA_LOGIN}?redirectTo=${encodeURIComponent(destino)}`);
}

/**
 * ----------------------------------------------------------------------------
 * INTERCEPTOR DE RESPUESTAS (RESPONSE INTERCEPTOR)
 * ----------------------------------------------------------------------------
 * Si el servidor responde 403 por token CSRF inválido o expirado,
 * renueva automáticamente el token y reintenta la petición original una vez.
 */
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (
      error.response?.status === 403 &&
      error.response?.data?.code === 'FST_CSRF_INVALID_TOKEN' &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;
      cachedCsrfToken = null;
      const newToken = await getCsrfToken();
      if (newToken) {
        originalRequest.headers['x-csrf-token'] = newToken;
        return apiClient(originalRequest);
      }
    }
    manejarSesionVencida(error);
    if (error.response?.status === 402 && error.response?.data?.code === 'LICENSE_EXPIRED') {
      window.dispatchEvent(new Event(EVENTO_LICENCIA_VENCIDA));
    }
    return Promise.reject(error);
  }
);

/**
 * Fachada (Wrapper) que expone los métodos HTTP habituales de Axios
 * para un consumo limpio y desacoplado en los servicios.
 */
function HttpClient() {
  return {
    get: apiClient.get,
    post: apiClient.post,
    patch: apiClient.patch,
    put: apiClient.put,
    delete: apiClient.delete,
  };
}

export { apiClient };
export default HttpClient();