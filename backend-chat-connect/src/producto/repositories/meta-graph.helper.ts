import type { Logger } from '@nestjs/common';

export const ORIGEN_META = 'https://graph.facebook.com';
const MAXIMO_PAGINAS = 200;

/** Meta respondió y no aceptó la petición (distinto de no haber podido comunicarse). */
export class RechazoDeMeta extends Error {}

/** Cuerpo de una respuesta de Meta. Lanza con el motivo que dé Meta si la rechazó. */
async function leerRespuesta(res: Response): Promise<any> {
  const cuerpo: any = await res.json().catch(() => null);
  if (!res.ok || !cuerpo || cuerpo.error) {
    throw new RechazoDeMeta(cuerpo?.error?.error_user_msg || cuerpo?.error?.message || `Meta respondió HTTP ${res.status}`);
  }
  return cuerpo;
}

export async function publicarEnMeta(url: string, metaToken: string, cuerpo: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${metaToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  return leerRespuesta(res);
}

/** Todos los elementos de una lista de Meta, siguiendo `paging.next` hasta la última página. */
export async function leerPaginasMeta(url: string, metaToken: string): Promise<any[]> {
  const elementos: any[] = [];
  let siguiente: string | undefined = url;
  for (let pagina = 0; siguiente; pagina++) {
    // El token solo viaja a Meta, aunque la respuesta apunte a otro sitio.
    if (new URL(siguiente).origin !== ORIGEN_META) throw new Error('Meta devolvió una página fuera de su dominio');
    if (pagina >= MAXIMO_PAGINAS) throw new Error('El catálogo de Meta tiene demasiadas páginas');
    const cuerpo = await leerRespuesta(await fetch(siguiente, { headers: { Authorization: `Bearer ${metaToken}` } }));
    elementos.push(...(cuerpo.data || []));
    siguiente = cuerpo.paging?.next;
  }
  return elementos;
}

export const indexarPorRetailer = (elementos: any[]) =>
  new Map<string, string>(elementos.filter((e) => e.retailer_id).map((e) => [e.retailer_id, e.id]));

/** Artículos y grupos ya publicados en el catálogo, indexados por `retailer_id`. */
export async function cargarIndiceCatalogo(catalogId: string, apiVersion: string, metaToken: string, logger: Logger) {
  const base = `${ORIGEN_META}/${apiVersion}/${catalogId}`;
  const [productos, grupos] = await Promise.all([
    // Sin la lista de artículos no se sabe qué actualizar y qué crear: el error se propaga.
    leerPaginasMeta(`${base}/products?limit=1000&fields=id,retailer_id`, metaToken),
    leerPaginasMeta(`${base}/product_groups?limit=1000&fields=id,retailer_id`, metaToken).catch((err: any) => {
      logger.warn(`[MetaCatalog] No se pudieron leer los grupos de productos: ${err.message}`);
      return [];
    }),
  ]);
  return { existingByRetailer: indexarPorRetailer(productos), existingGroupByRetailer: indexarPorRetailer(grupos) };
}
