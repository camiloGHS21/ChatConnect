import { vi } from 'vitest';

const POR_PAGINA = 2;

/** Catálogo de Meta en memoria: pagina de a dos artículos, guarda los envíos y puede rechazarlos. */
export function crearMetaSimulado() {
  const articulos: { id: string; retailer_id: string }[] = [];
  const rechazos = new Map<string, { mensaje: string; soloEnvios: boolean }>();
  const enviados: Record<string, any> = {};

  const responder = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });

  const meta = {
    articulos,
    /** Sustituye la dirección de la página siguiente (para probar que no se sigue fuera de Meta). */
    paginaSiguiente: '',
    /**
     * `destino` es el id del artículo, o `products` / `product_groups`. Con `soloEnvios` las lecturas
     * de ese destino siguen respondiendo (para rechazar solo la creación).
     */
    rechazar: (destino: string, mensaje: string, soloEnvios = false) => rechazos.set(destino, { mensaje, soloEnvios }),
    envios: () => enviados,
    fetch: vi.fn(async (url: string, opciones?: RequestInit) => {
      const direccion = new URL(url);
      const recurso = direccion.pathname.split('/').pop()!;
      const rechazo = rechazos.get(recurso);
      if (rechazo && (!rechazo.soloEnvios || opciones?.method === 'POST')) {
        return responder({ error: { message: rechazo.mensaje } }, 400);
      }
      if (opciones?.method === 'POST') {
        enviados[recurso] = JSON.parse(String(opciones.body));
        const articulo = articulos.find((a) => a.id === recurso);
        if (articulo && enviados[recurso].retailer_id) articulo.retailer_id = enviados[recurso].retailer_id;
        return responder({ success: true, id: recurso });
      }
      if (recurso !== 'products') return responder({ data: [] });
      const desde = Number(direccion.searchParams.get('after') || 0);
      const hasta = desde + POR_PAGINA;
      const siguiente = meta.paginaSiguiente || `${direccion.origin}${direccion.pathname}?after=${hasta}`;
      return responder({
        data: articulos.slice(desde, hasta),
        ...(hasta < articulos.length ? { paging: { next: siguiente } } : {}),
      });
    }),
  };
  return meta;
}
