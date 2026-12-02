/**
 * Roles por tenant (RNF-05): 'administrador' y 'asesor'.
 * 'admin' y el valor histórico por defecto de la tabla ('usuario') se tratan como administrador para
 * no dejar fuera a cuentas creadas antes de existir los roles. Cualquier otro valor NO es administrador.
 */
export const ROL_ADMIN = 'administrador';
export const ROL_ASESOR = 'asesor';
export const ROLES_ASIGNABLES = [ROL_ADMIN, ROL_ASESOR] as const;

const ROLES_ADMIN = new Set([ROL_ADMIN, 'admin', 'usuario']);

export const normalizarRol = (rol: unknown): string => String(rol ?? '').trim().toLowerCase();
export const esRolAdmin = (rol: unknown): boolean => ROLES_ADMIN.has(normalizarRol(rol));
