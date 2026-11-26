import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'chatconnect:isPublic';

/**
 * Marca un controlador o una ruta como pública: el JwtAuthGuard global no
 * exigirá token. Úsese solo en rutas previas a la autenticación (login, CSRF).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
