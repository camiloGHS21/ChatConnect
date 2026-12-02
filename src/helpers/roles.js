/**
 * Roles por empresa (RNF-05). Espeja backend/src/login/roles.ts: el backend es quien hace cumplir
 * los permisos (403); esto solo oculta lo que el usuario no podría usar.
 */
export const ROL_ADMIN = 'administrador';
export const ROL_ASESOR = 'asesor';

const ROLES_ADMIN = new Set([ROL_ADMIN, 'admin', 'usuario']);

export const normalizarRol = (rol) => String(rol ?? '').trim().toLowerCase();
export const esAdmin = (rol) => ROLES_ADMIN.has(normalizarRol(rol));

/** Rol de la sesión guardada ({ token, user, empresa }). */
export const rolDeSesion = (sesion) => sesion?.user?.rol;

export const ETIQUETA_ROL = { [ROL_ADMIN]: 'Administrador', [ROL_ASESOR]: 'Asesor' };
