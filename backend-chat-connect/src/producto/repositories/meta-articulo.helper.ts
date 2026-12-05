import type { DataSource } from 'typeorm';
import { sanitizeMetaText } from './meta-catalog.helper.js';

/** Reglas de cada artículo de Meta, comunes a la sincronización completa y a la que se hace al editar. */
export const refPrincipalDe = (prod: any): string =>
  String(prod.referencia_principal || prod.codigo_interno || `PROD-${prod.id_producto}`).trim();

export const retailerIdDeVariante = (v: any, refPrincipal: string): string =>
  String(v.sku || v.referencia || `${refPrincipal}-VAR-${v.id_producto_variante}`).trim();

export const nombreDeArticulo = (prod: any) => sanitizeMetaText(prod.nombre, true);

export const nombreDeVariante = (prod: any, v: any) =>
  sanitizeMetaText(`${prod.nombre} ${v.sku ? `(${v.sku})` : ''}`, true);

export const precioDeVenta = (prod: any) => Number(prod.precio_impuesto || prod.precio_base) || 0;

export const enCentavos = (precio: number) => Math.round(precio * 100);

export const disponibilidadMeta = (unidades: unknown) => (Number(unidades) > 0 ? 'in stock' : 'out of stock');

/**
 * Variantes del producto, activas e inactivas. `disponible` es existencia menos reservado de cada
 * variante. Si el producto no lleva inventario por variante (ninguna fila la indica, como ocurre con
 * el inventario inicial), todas comparten el total del producto.
 */
export async function consultarVariantes(dataSource: DataSource, productoId: number, empresaId: number): Promise<any[]> {
  return dataSource.query(
    `SELECT
       v.id_producto_variante, v.sku, v.codigo_barras, v.referencia, v.precio, v.estado,
       GREATEST(0, COALESCE((
         SELECT SUM(i.existencia - i.reservado) FROM public.inventario i
          WHERE i.empresa_id = $2 AND i.producto_id = v.producto_id
            AND (i.producto_variante_id = v.id_producto_variante OR NOT EXISTS (
                  SELECT 1 FROM public.inventario x
                   WHERE x.empresa_id = $2 AND x.producto_id = v.producto_id AND x.producto_variante_id IS NOT NULL))
       ), 0))::int AS disponible,
       COALESCE(
         JSON_AGG(
           JSON_BUILD_OBJECT('attr_nombre', a.nombre, 'attr_codigo', a.codigo, 'comp_nombre', ac.nombre)
         ) FILTER (WHERE ac.id_atributo_componente IS NOT NULL),
         '[]'::json
       ) AS componentes
     FROM public.producto_variante v
     LEFT JOIN public.variante_componente vc ON vc.producto_variante_id = v.id_producto_variante
     LEFT JOIN public.atributo_componente ac ON ac.id_atributo_componente = vc.atributo_componente_id
     LEFT JOIN public.atributo a ON a.id_atributo = ac.atributo_id
     WHERE v.producto_id = $1
     GROUP BY v.id_producto_variante, v.producto_id, v.sku, v.codigo_barras, v.referencia, v.precio, v.estado
     ORDER BY v.id_producto_variante ASC;`,
    [productoId, empresaId],
  );
}

/** `retailer_id` con el que puede estar publicada cada variante que el producto tiene ahora. */
export async function retailerIdsDeVariantes(dataSource: DataSource, productoId: number, empresaId: number) {
  const filas: any[] = await dataSource.query(
    `SELECT v.id_producto_variante, v.sku, v.referencia, p.id_producto, p.codigo_interno,
            (SELECT pr.referencia FROM public.producto_referencia pr
              WHERE pr.producto_id = p.id_producto AND pr.estado = 'activo'
              ORDER BY pr.id_producto_referencia ASC LIMIT 1) AS referencia_principal
       FROM public.producto_variante v
       JOIN public.producto p ON p.id_producto = v.producto_id
      WHERE v.producto_id = $1 AND p.empresa_id = $2;`,
    [productoId, empresaId],
  );
  return filas.map((fila) => retailerIdDeVariante(fila, refPrincipalDe(fila)));
}

/** De esas referencias, las que ningún otro producto de la empresa usa. */
export async function referenciasSinOtroProducto(
  dataSource: DataSource,
  referencias: string[],
  productoId: number,
  empresaId: number,
) {
  if (referencias.length === 0) return referencias;
  const usadas: { ref: string }[] = await dataSource.query(
    `SELECT t.ref FROM unnest($1::text[]) AS t(ref)
      WHERE EXISTS (
        SELECT 1 FROM public.producto p
          LEFT JOIN public.producto_variante v ON v.producto_id = p.id_producto
          LEFT JOIN public.producto_referencia pr ON pr.producto_id = p.id_producto AND pr.estado = 'activo'
         WHERE p.empresa_id = $2 AND p.id_producto <> $3
           AND t.ref IN (p.codigo_interno, pr.referencia, COALESCE(NULLIF(v.sku, ''), v.referencia)));`,
    [referencias, empresaId, productoId],
  );
  const ocupadas = new Set(usadas.map((u) => u.ref));
  return referencias.filter((ref) => !ocupadas.has(ref));
}
