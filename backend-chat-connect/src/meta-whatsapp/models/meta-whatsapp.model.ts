/**
 * La tabla `public.canal` ya tiene su entidad TypeORM en el módulo de productos
 * (la comparten catálogo y WhatsApp). Se reexporta para no duplicar el mapeo.
 */
export { CanalModel } from '../../producto/models/canal-secuencia.model.js';
