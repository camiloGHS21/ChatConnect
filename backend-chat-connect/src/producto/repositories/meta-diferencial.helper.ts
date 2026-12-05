import type { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import {
  consultarVariantes,
  disponibilidadMeta,
  enCentavos,
  nombreDeArticulo,
  nombreDeVariante,
  precioDeVenta,
  referenciasSinOtroProducto,
  refPrincipalDe,
  retailerIdDeVariante,
} from './meta-articulo.helper.js';
import { ORIGEN_META, indexarPorRetailer, leerPaginasMeta, publicarEnMeta } from './meta-graph.helper.js';

const PREFIJO_ERROR = 'Actualización en Meta:';
// No empieza como el anterior a propósito: una edición posterior no puede reintentarlo ni debe borrarlo.
const PREFIJO_ANTIGUOS = 'Artículos antiguos sin marcar como agotados en Meta';
const PREFIJO_REFERENCIA = 'Meta no aceptó cambiar la referencia';

/** Con qué `retailer_id` podía estar publicado el producto antes de guardar la edición. */
export interface PublicadoAntes {
  principal?: string;
  variantes: string[];
}

/** Artículos que el producto puede tener publicados, por `retailer_id`, y lo que debe mostrar cada uno. */
function articulosDeProducto(prod: any, variantes: any[]) {
  const refPrincipal = refPrincipalDe(prod);
  const precio = precioDeVenta(prod);
  const datos = (name: string, valor: number, unidades: unknown) => ({
    name,
    price: enCentavos(valor),
    currency: 'COP',
    availability: disponibilidadMeta(unidades),
  });
  const articulos = new Map<string, Record<string, unknown>>();
  const activas = variantes.filter((v) => v.estado === 'activo');
  // El orden decide quién manda si comparten referencia: variante activa antes que variante retirada.
  for (const v of variantes.filter((v) => v.estado !== 'activo')) {
    articulos.set(retailerIdDeVariante(v, refPrincipal), { availability: 'out of stock' });
  }
  // Con variantes activas, la publicación completa no publica el producto bajo su referencia principal.
  if (activas.length === 0) articulos.set(refPrincipal, datos(nombreDeArticulo(prod), precio, prod.disponible));
  for (const v of activas) {
    articulos.set(retailerIdDeVariante(v, refPrincipal), datos(nombreDeVariante(prod, v), Number(v.precio || precio), v.disponible));
  }
  return articulos;
}

const mensajeDeRechazo = (detalle: string, antiguos: string[]) =>
  antiguos.length ? `${PREFIJO_ANTIGUOS} (${antiguos.join(', ')}). ${detalle}` : `${PREFIJO_ERROR} ${detalle}`;

async function registrarRechazo(dataSource: DataSource, logger: Logger, productoId: number, mensaje: string) {
  logger.warn(`[MetaCatalog] Producto ${productoId}. ${mensaje}`);
  try {
    await dataSource.query(
      `UPDATE public.producto SET meta_sync_status = 'error', meta_sync_error = $1 WHERE id_producto = $2;`,
      [mensaje, productoId],
    );
  } catch (err: any) {
    logger.warn(`[MetaCatalog] No se pudo guardar el rechazo del producto ${productoId}: ${err.message}`);
  }
}

/**
 * Lleva nombre, precio y disponibilidad a cada artículo del producto que ya esté publicado, y marca
 * agotados los que dejaron de corresponderle: variante borrada, SKU o referencia cambiados, o el
 * artículo simple de un producto que ahora tiene variantes.
 * No lanza: los rechazos quedan en el registro y en `producto.meta_sync_error`.
 */
export async function actualizarArticulosEnMeta(
  dataSource: DataSource,
  logger: Logger,
  prod: any,
  empresaId: number,
  antes: PublicadoAntes = { variantes: [] },
) {
  let antiguos: string[] = [];
  try {
    const metaToken =
      process.env.META_PERMANENT_TOKEN || process.env.META_SYSTEM_TOKEN || process.env.META_ACCESS_TOKEN;
    const apiVersion = process.env.META_API_VERSION || 'v21.0';

    const canalRows = await dataSource.query(
      `SELECT catalog_id FROM public.canal WHERE empresa_id = $1 AND tipo = 'whatsapp' LIMIT 1;`,
      [empresaId],
    );
    const catalogId = canalRows[0]?.catalog_id;
    if (!metaToken || !catalogId) return;

    const variantes = await consultarVariantes(dataSource, prod.id_producto, empresaId);
    const articulos = articulosDeProducto(prod, variantes);
    const refPrincipal = refPrincipalDe(prod);
    const candidatas = [...new Set([...antes.variantes, antes.principal, refPrincipal])];
    const sobrantes = await referenciasSinOtroProducto(
      dataSource,
      candidatas.filter((ref): ref is string => !!ref && !articulos.has(ref)),
      prod.id_producto,
      empresaId,
    );
    // La referencia principal vigente se vuelve a revisar en cada edición; las anteriores solo se conocen ahora.
    antiguos = sobrantes.filter((ref) => ref !== refPrincipal);
    for (const ref of sobrantes) articulos.set(ref, { availability: 'out of stock' });
    const publicados = indexarPorRetailer(
      await leerPaginasMeta(`${ORIGEN_META}/${apiVersion}/${catalogId}/products?limit=1000&fields=id,retailer_id`, metaToken),
    );

    // Si un producto simple estrena una referencia que aún no está en el catálogo, la publicación completa
    // reutiliza por `fb_product_id` el artículo anterior: ese sigue siendo el vigente y se renombra.
    const anterior = antes.principal;
    const renombrar =
      !!anterior &&
      antiguos.includes(anterior) &&
      !variantes.some((v) => v.estado === 'activo') &&
      !publicados.has(refPrincipal) &&
      publicados.get(anterior) === String(prod.fb_product_id);
    if (renombrar) articulos.set(anterior, { ...articulos.get(refPrincipal), retailer_id: refPrincipal });

    const rechazos: string[] = [];
    let referenciaRechazada = false;
    const antiguosRechazados: string[] = [];
    let actualizados = 0;
    for (const [retailerId, cambios] of articulos) {
      const metaId = publicados.get(retailerId);
      if (!metaId) continue;
      try {
        await publicarEnMeta(`${ORIGEN_META}/${apiVersion}/${metaId}`, metaToken, cambios);
        actualizados++;
      } catch (err: any) {
        rechazos.push(`${retailerId}: ${err.message}`);
        if (renombrar && retailerId === anterior) referenciaRechazada = true;
        else if (antiguos.includes(retailerId)) antiguosRechazados.push(retailerId);
      }
    }

    if (rechazos.length > 0) {
      const detalle = rechazos.join('; ');
      const mensaje = referenciaRechazada
        ? `${PREFIJO_REFERENCIA} ${anterior} por ${refPrincipal}. ${detalle}`
        : mensajeDeRechazo(detalle, antiguosRechazados);
      await registrarRechazo(dataSource, logger, prod.id_producto, mensaje);
    } else if (actualizados > 0) {
      // Solo se limpia lo que dejó una actualización anterior, no los errores de la publicación completa.
      await dataSource.query(
        `UPDATE public.producto SET meta_sync_status = 'sincronizado', meta_sync_error = NULL, meta_synced_at = NOW()
         WHERE id_producto = $1 AND meta_sync_error LIKE $2;`,
        [prod.id_producto, `${PREFIJO_ERROR}%`],
      );
    }
  } catch (err: any) {
    await registrarRechazo(dataSource, logger, prod.id_producto, mensajeDeRechazo(err.message, antiguos));
  }
}
