/**
 * Inventario por variante. Un producto lo lleva así cuando alguna de sus filas de inventario tiene
 * variante; entonces cada ajuste toca solo la variante elegida.
 */

/** Id que representa las unidades guardadas sin variante en un producto que ya se lleva por variante. */
export const SIN_VARIANTE = 0;

/**
 * Existencias por variante del producto `p` como arreglo JSON, o NULL si no lleva inventario por
 * variante. Incluye las variantes activas sin filas (en cero) y las unidades sin variante asignada.
 */
export const SQL_STOCK_POR_VARIANTE = `
  SELECT CASE WHEN EXISTS (
           SELECT 1 FROM public.inventario x
            WHERE x.empresa_id = p.empresa_id AND x.producto_id = p.id_producto AND x.producto_variante_id IS NOT NULL
         ) THEN (
           SELECT JSON_AGG(f ORDER BY f.id) FROM (
             SELECT pv.id_producto_variante AS id, pv.sku,
                    (SELECT STRING_AGG(ac.nombre, ' · ' ORDER BY ac.atributo_id, ac.id_atributo_componente)
                       FROM public.variante_componente vc
                       JOIN public.atributo_componente ac ON ac.id_atributo_componente = vc.atributo_componente_id
                      WHERE vc.producto_variante_id = pv.id_producto_variante) AS nombre,
                    COALESCE(SUM(i.existencia), 0)::int AS existencia,
                    COALESCE(SUM(i.reservado), 0)::int AS reservado
               FROM public.producto_variante pv
               LEFT JOIN public.inventario i
                 ON i.producto_variante_id = pv.id_producto_variante AND i.empresa_id = p.empresa_id
              WHERE pv.producto_id = p.id_producto
              GROUP BY pv.id_producto_variante
             HAVING pv.estado = 'activo' OR COALESCE(SUM(i.existencia), 0) > 0
             UNION ALL
             SELECT ${SIN_VARIANTE}, NULL, NULL, SUM(i.existencia)::int, SUM(i.reservado)::int
               FROM public.inventario i
              WHERE i.empresa_id = p.empresa_id AND i.producto_id = p.id_producto AND i.producto_variante_id IS NULL
             HAVING SUM(i.existencia) > 0
           ) f
         ) END`;

const nombreVariante = (v: any) =>
  Number(v.id) === SIN_VARIANTE ? 'Sin variante asignada' : v.nombre || v.sku || `Variante ${v.id}`;

export const mapearStockPorVariante = (lista: any[] | null | undefined) =>
  (lista || []).map((v) => {
    const existencia = Number(v.existencia || 0);
    const reservado = Number(v.reservado || 0);
    return {
      id: Number(v.id),
      nombre: nombreVariante(v),
      sku: v.sku || '',
      existencia,
      reservado,
      disponible: Math.max(0, existencia - reservado),
    };
  });
