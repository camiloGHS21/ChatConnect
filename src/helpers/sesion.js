import { deleteCookie, getCookie } from 'cookies-next';

/** Clave compartida de la sesión en cookie y localStorage. */
export const AUTH_SESSION_KEY = '_REBACK_AUTH_KEY_';

/**
 * Lee la sesión persistida ({ token, user, empresa }) desde la cookie o,
 * como respaldo, desde localStorage. Devuelve null si no hay sesión válida.
 */
export function leerSesion() {
  const leer = (fn) => {
    try {
      return fn() || null;
    } catch {
      return null; // Cookies o localStorage no disponibles.
    }
  };
  const raw =
    leer(() => getCookie(AUTH_SESSION_KEY)?.toString()) ||
    leer(() => (typeof window !== 'undefined' ? window.localStorage?.getItem(AUTH_SESSION_KEY) : null));
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Empresa (tenant) de la sesión activa. Los servicios la usan por defecto en
 * `?empresa_id=`. El backend la vuelve a imponer desde el JWT, así que este
 * valor es informativo: nunca concede acceso a otra empresa. Sin sesión
 * devuelve 1 solo para conservar el formato de la URL (la API responderá 401).
 */
export function getEmpresaIdSesion() {
  const sesion = leerSesion();
  const id = Number(sesion?.user?.empresa_id ?? sesion?.empresa?.id);
  return Number.isInteger(id) && id > 0 ? id : 1;
}

/** Elimina la sesión persistida (cookie y localStorage). */
export function borrarSesion() {
  // Cookie y localStorage se limpian por separado: si uno falla, el otro igual se borra.
  try {
    deleteCookie(AUTH_SESSION_KEY);
  } catch {
    // Sin document.cookie disponible.
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(AUTH_SESSION_KEY);
    }
  } catch {
    // localStorage bloqueado por el navegador.
  }
}
