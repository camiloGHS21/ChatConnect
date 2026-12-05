import { BadRequestException } from '@nestjs/common';

/** Reglas de precio, atributos y variantes de una línea de venta (funciones puras). */

export const redondear = (n: number) => Math.round(n * 100) / 100;

export type Impuesto = { id: number; nombre: string; porcentaje: number; valor_fijo: number };
export type Componente = { id: number; nombre: string; valor: string | null };
export type Atributo = {
  id: number;
  nombre: string;
  obligatorio: boolean;
  multiple: boolean;
  componentes: Componente[];
};
export type Variante = {
  id: number;
  sku: string;
  codigo_barras: string;
  referencia: string;
  precio_final: number | null;
  componentes: number[];
};

/** Impuestos de venta activos de cada producto, como arreglo JSON. */
export const SQL_IMPUESTOS = `
  SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT(
           'id', i.id_impuesto, 'nombre', i.nombre,
           'porcentaje', COALESCE(i.porcentaje, 0),
           'valor_fijo', CASE WHEN COALESCE(i.porcentaje, 0) = 0 THEN COALESCE(i.valor, 0) ELSE 0 END
         ) ORDER BY i.id_impuesto), '[]'::json)
    FROM public.producto_impuesto_venta piv
    JOIN public.impuesto i ON i.id_impuesto = piv.impuesto_id
   WHERE piv.producto_id = p.id_producto AND piv.estado = 'activo' AND i.empresa_id = p.empresa_id`;

/** Atributos activos del producto con los componentes habilitados para él. */
export const SQL_ATRIBUTOS = `
  SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT(
           'id', a.id_atributo, 'nombre', a.nombre,
           'obligatorio', (pa.obligatorio OR a.obligatorio), 'multiple', a.permite_multiples AND NOT a.genera_variante,
           'componentes', (
             SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('id', ac.id_atributo_componente, 'nombre', ac.nombre, 'valor', ac.valor)
                    ORDER BY pac.orden, ac.orden, ac.id_atributo_componente), '[]'::json)
               FROM public.producto_atributo_componente pac
               JOIN public.atributo_componente ac ON ac.id_atributo_componente = pac.atributo_componente_id
              WHERE pac.producto_atributo_id = pa.id_producto_atributo AND pac.estado = 'activo' AND ac.estado = 'activo')
         ) ORDER BY pa.orden, a.id_atributo), '[]'::json)
    FROM public.producto_atributo pa
    JOIN public.atributo a ON a.id_atributo = pa.atributo_id
   WHERE pa.producto_id = p.id_producto AND pa.estado = 'activo' AND a.estado = 'activo'`;

/** Variantes activas con sus componentes y la disponibilidad de sus filas de inventario. */
export const SQL_VARIANTES = `
  SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT(
           'id', pv.id_producto_variante, 'sku', pv.sku, 'codigo_barras', pv.codigo_barras,
           'referencia', pv.referencia, 'precio_final', pv.precio,
           'componentes', (SELECT COALESCE(JSON_AGG(vc.atributo_componente_id), '[]'::json)
                             FROM public.variante_componente vc WHERE vc.producto_variante_id = pv.id_producto_variante),
           'disponible', (SELECT SUM(GREATEST(0, v.existencia - v.reservado)) FROM public.inventario v
                           WHERE v.empresa_id = p.empresa_id AND v.producto_variante_id = pv.id_producto_variante)
         ) ORDER BY pv.id_producto_variante), '[]'::json)
    FROM public.producto_variante pv
   WHERE pv.producto_id = p.id_producto AND pv.estado = 'activo'`;

export const mapearImpuestos = (lista: any[]): Impuesto[] =>
  (lista || []).map((i) => ({
    id: Number(i.id),
    nombre: i.nombre,
    porcentaje: Number(i.porcentaje || 0),
    valor_fijo: Number(i.valor_fijo || 0),
  }));

/** Atributos sin ningún componente habilitado no se pueden elegir: se omiten. */
export const mapearAtributos = (lista: any[]): Atributo[] =>
  (lista || [])
    .map((a) => ({
      id: Number(a.id),
      nombre: a.nombre,
      obligatorio: Boolean(a.obligatorio),
      multiple: Boolean(a.multiple),
      componentes: (a.componentes || []).map((c: any) => ({ id: Number(c.id), nombre: c.nombre, valor: c.valor || null })),
    }))
    .filter((a) => a.componentes.length > 0);

/** El precio de la variante incluye impuestos: se despeja la base para liquidar igual que el producto. */
export function precioBaseVariante(precioFinal: number | null, precioProducto: number, impuestos: Impuesto[]) {
  if (precioFinal === null || precioFinal === undefined) return precioProducto;
  const porcentaje = impuestos.reduce((s, i) => s + i.porcentaje, 0);
  const fijo = impuestos.reduce((s, i) => s + i.valor_fijo, 0);
  return redondear(Math.max(0, Number(precioFinal) - fijo) / (1 + porcentaje / 100));
}

/**
 * Valida la variante y los componentes pedidos contra lo que el producto permite y arma la nota de la
 * línea. La nota termina en «SKU: …» para saber qué variante reservó inventario.
 */
export function resolverOpciones(
  producto: { nombre: string; atributos: Atributo[]; variantes: Variante[] },
  varianteId: number | null,
  componentes: number[],
) {
  const { nombre, atributos, variantes } = producto;
  let variante: Variante | null = null;
  if (variantes.length) {
    variante = variantes.find((v) => v.id === varianteId) || null;
    if (!variante) throw new BadRequestException(`Elige una variante disponible de "${nombre}".`);
  } else if (varianteId) {
    throw new BadRequestException(`"${nombre}" no maneja variantes.`);
  }

  const elegidos = new Set(componentes);
  variante?.componentes.forEach((id) => elegidos.add(id));
  const partes: string[] = [];
  const reconocidos = new Set<number>(variante?.componentes || []);
  for (const atributo of atributos) {
    const seleccion = atributo.componentes.filter((c) => elegidos.has(c.id));
    seleccion.forEach((c) => reconocidos.add(c.id));
    if (atributo.obligatorio && !seleccion.length) {
      throw new BadRequestException(`Selecciona ${atributo.nombre} para "${nombre}".`);
    }
    if (!atributo.multiple && seleccion.length > 1) {
      throw new BadRequestException(`Solo puedes elegir una opción de ${atributo.nombre} para "${nombre}".`);
    }
    if (seleccion.length) partes.push(`${atributo.nombre}: ${seleccion.map((c) => c.nombre).join(', ')}`);
  }
  if ([...elegidos].some((id) => !reconocidos.has(id))) {
    throw new BadRequestException(`Hay opciones que no pertenecen a "${nombre}".`);
  }
  if (variante) partes.push(`SKU: ${variante.sku || `#${variante.id}`}`);
  return { variante, nota: partes.join(' · ') || null };
}
