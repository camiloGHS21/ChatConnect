import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/**
 * Existencias por atributo (talla, color…): convierte las opciones elegidas en la variante del
 * producto, creándola solo para opciones ya configuradas en el producto.
 */

type Consulta = Pick<EntityManager, 'query'>;

/** Variantes del producto con sus componentes y existencias. */
const SQL_VARIANTES_PRODUCTO = `
  SELECT pv.id_producto_variante AS id,
         ARRAY(SELECT vc.atributo_componente_id::int FROM public.variante_componente vc
                WHERE vc.producto_variante_id = pv.id_producto_variante ORDER BY 1) AS componentes,
         COALESCE((SELECT SUM(i.existencia) FROM public.inventario i
                    WHERE i.producto_variante_id = pv.id_producto_variante), 0)::int AS existencia
    FROM public.producto_variante pv
   WHERE pv.producto_id = $1
   ORDER BY pv.id_producto_variante`;

// La misma consulta delimita las opciones mostradas y las que acepta el ajuste.
const SQL_ASIGNADOS = `
  SELECT a.id_atributo::int AS id, a.nombre, a.genera_variante,
         COALESCE(JSON_AGG(JSON_BUILD_OBJECT('id', c.id_atributo_componente::int, 'nombre', c.nombre)
           ORDER BY pac.orden, c.orden, c.id_atributo_componente)
           FILTER (WHERE c.id_atributo_componente IS NOT NULL), '[]'::json) AS componentes
    FROM public.producto_atributo pa
    JOIN public.producto p ON p.id_producto = pa.producto_id AND p.empresa_id = $1
    JOIN public.atributo a ON a.id_atributo = pa.atributo_id AND a.empresa_id = p.empresa_id
      AND a.estado = 'activo'
    LEFT JOIN public.producto_atributo_componente pac ON pac.producto_atributo_id = pa.id_producto_atributo
      AND pac.estado = 'activo'
    LEFT JOIN public.atributo_componente c ON c.id_atributo_componente = pac.atributo_componente_id
      AND c.atributo_id = a.id_atributo AND c.empresa_id = p.empresa_id AND c.estado = 'activo'
   WHERE pa.producto_id = $2 AND pa.estado = 'activo'
   GROUP BY a.id_atributo, pa.orden
   ORDER BY pa.orden, a.nombre`;

// Si el producto se quedó sin asociación pero sus variantes aún tienen unidades, las opciones salen de ellas.
const SQL_DE_VARIANTES = `
  SELECT a.id_atributo::int AS id, a.nombre, true AS genera_variante,
         JSON_AGG(JSON_BUILD_OBJECT('id', c.id_atributo_componente::int, 'nombre', c.nombre)
           ORDER BY c.orden, c.id_atributo_componente) AS componentes
    FROM public.atributo a
    JOIN public.atributo_componente c ON c.atributo_id = a.id_atributo AND c.estado = 'activo'
   WHERE a.empresa_id = $1 AND a.estado = 'activo' AND c.id_atributo_componente IN (
     SELECT vc.atributo_componente_id FROM public.producto_variante pv
       JOIN public.producto p ON p.id_producto = pv.producto_id AND p.empresa_id = $1
       JOIN public.variante_componente vc ON vc.producto_variante_id = pv.id_producto_variante
      WHERE pv.producto_id = $2 AND (pv.estado = 'activo' OR EXISTS (
        SELECT 1 FROM public.inventario i WHERE i.producto_variante_id = pv.id_producto_variante AND i.existencia > 0)))
   GROUP BY a.id_atributo
   ORDER BY a.nombre`;

type Grupo = { id: number; genera_variante: boolean; componentes: { id: number; nombre: string }[] };

async function gruposDelProducto(db: Consulta, empresaId: number, productoId: number): Promise<Grupo[]> {
  const asignados = await db.query(SQL_ASIGNADOS, [empresaId, productoId]);
  if (asignados.length) return asignados;
  return db.query(SQL_DE_VARIANTES, [empresaId, productoId]);
}

export async function opcionesDeExistencia(db: Consulta, empresaId: number, productoId: number) {
  const atributos = await gruposDelProducto(db, empresaId, productoId);
  const variantes = await db.query(SQL_VARIANTES_PRODUCTO, [productoId]);
  return { asignados: atributos.length > 0, atributos, variantes };
}

/** Devuelve la variante con exactamente esos componentes; si no existe, la crea. */
export async function variantePorComponentes(
  em: Consulta,
  empresaId: number,
  productoId: number,
  componentes: number[],
): Promise<number> {
  const ids = [...new Set(componentes.map(Number))].sort((a, b) => a - b);
  if (!ids.length || ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new BadRequestException('Las opciones elegidas no son válidas.');
  }
  // Se bloquea el producto para que dos entradas a la vez no creen la misma variante.
  const [producto] = await em.query(
    `SELECT codigo_interno FROM public.producto WHERE id_producto = $1 AND empresa_id = $2 FOR UPDATE`,
    [productoId, empresaId],
  );
  const grupos = await gruposDelProducto(em, empresaId, productoId);
  const requeridos = grupos.filter(g => g.genera_variante);
  const elegidos = requeridos.flatMap(g => g.componentes.filter(c => ids.includes(c.id)));
  if (!producto || elegidos.length !== ids.length || ids.length !== componentes.length) {
    throw new BadRequestException('Elige una sola opción válida por cada atributo del producto.');
  }
  if (requeridos.some(g => g.componentes.filter(c => ids.includes(c.id)).length !== 1)) {
    throw new BadRequestException('Elige una opción de cada atributo que ya usa este producto.');
  }

  const variantes: { id: number; componentes: number[] }[] = await em.query(SQL_VARIANTES_PRODUCTO, [productoId]);
  const firma = ids.join(',');
  const existente = variantes.find((v) => (v.componentes || []).join(',') === firma);
  if (existente) {
    await em.query(`UPDATE public.producto_variante SET estado = 'activo' WHERE id_producto_variante = $1`, [existente.id]);
    return Number(existente.id);
  }

  const base = [producto.codigo_interno || `P${productoId}`, ...elegidos.map((c) => c.nombre)]
    .join('-')
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 140);
  const [repetido] = await em.query(`SELECT 1 FROM public.producto_variante WHERE producto_id = $1 AND sku = $2`, [productoId, base]);
  const sku = repetido ? `${base}-${ids.join('-')}` : base;
  // Sin precio propio: la variante usa el precio del producto.
  const [nueva] = await em.query(
    `INSERT INTO public.producto_variante (producto_id, sku, precio, estado)
     VALUES ($1, $2, NULL, 'activo') RETURNING id_producto_variante AS id`,
    [productoId, sku],
  );
  for (const id of ids) {
    await em.query(
      `INSERT INTO public.variante_componente (producto_variante_id, atributo_componente_id) VALUES ($1, $2)`,
      [nueva.id, id],
    );
  }
  return Number(nueva.id);
}
