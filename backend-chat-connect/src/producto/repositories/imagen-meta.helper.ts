import type { DataSource } from 'typeorm';
import { resolverUrlPublicaImagen } from './image-upload.helper.js';

export const ERROR_IMAGEN_NO_PUBLICA =
  'Las imágenes del producto no tienen una dirección pública y no se envió a Meta. ' +
  'Configure FREEIMAGE_API_KEY en el backend o use una URL https.';

/**
 * Imágenes del producto que Meta puede descargar, con la principal primero. Las que se logran subir
 * quedan guardadas con su URL pública; las demás se omiten y conservan en la base su valor original.
 */
export async function imagenesPublicasDeProducto(dataSource: DataSource, productoId: number) {
  const filas: any[] = await dataSource.query(
    `SELECT id_producto_imagen AS id, url, nombre, principal, orden
     FROM public.producto_imagen WHERE producto_id = $1 AND estado = 'activo'
     ORDER BY principal DESC, orden ASC, id_producto_imagen ASC;`,
    [productoId],
  );
  const publicas: any[] = [];
  for (const fila of filas) {
    const url = await resolverUrlPublicaImagen(fila.url);
    if (!url) continue;
    if (url !== fila.url) {
      await dataSource.query(`UPDATE public.producto_imagen SET url = $1 WHERE id_producto_imagen = $2;`, [url, fila.id]);
    }
    publicas.push({ ...fila, url });
  }
  if (filas.length > 0 && publicas.length === 0) throw new Error(ERROR_IMAGEN_NO_PUBLICA);
  return publicas;
}
