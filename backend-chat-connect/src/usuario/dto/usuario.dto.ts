/** Alta de un usuario de la empresa (Administrador o Asesor). */
export class CrearUsuarioDto {
  nombre: string;
  apellido?: string;
  email: string;
  /** Mínimo 8 caracteres. Se guarda con bcrypt; nunca se devuelve. */
  password: string;
  /** 'administrador' | 'asesor' */
  rol: string;
}

/** Cambios permitidos sobre un usuario existente (todos opcionales). */
export class ActualizarUsuarioDto {
  nombre?: string;
  apellido?: string;
  rol?: string;
  /** 'activo' | 'inactivo' */
  estado?: string;
  /** Nueva contraseña (restablecimiento por el administrador). */
  password?: string;
}
