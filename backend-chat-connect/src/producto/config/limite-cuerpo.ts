import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/** Las imágenes subidas desde el equipo viajan en base64 dentro del producto. */
export const LIMITE_CUERPO_PRODUCTO = 15 * 1024 * 1024;

/**
 * Amplía el límite de 1 MB de Fastify solo al crear y editar productos.
 * Debe llamarse antes de que la aplicación registre sus rutas.
 */
export function ampliarLimiteDeProducto(app: NestFastifyApplication) {
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRoute', (ruta) => {
      const guarda = [ruta.method].flat().some((m) => ['POST', 'PUT', 'PATCH'].includes(m));
      if (guarda && /^\/productos(\/:id)?$/.test(ruta.url)) ruta.bodyLimit = LIMITE_CUERPO_PRODUCTO;
    });
}
