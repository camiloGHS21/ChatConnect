import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/**
 * Existencias por atributo (talla, color…): convierte las opciones elegidas en la variante del
 * producto, creándola y asociando el atributo si todavía no existe.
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

/** Atributos que ya definen las variantes del producto. */
const SQL_ATRIBUTOS_EN_USO = `
  SELECT DISTINCT ac.atributo_id::int AS id
    FROM public.producto_variante pv
    JOIN public.variante_componente vc ON vc.producto_variante_id = pv.id_producto_variante
    JOIN public.atributo_componente ac ON ac.id_atributo_componente = vc.atributo_componente_id
   WHERE pv.producto_id = $1 AND pv.estado = 'activo'`;

/**
 * Lo que se puede elegir al agregar existencias. Si el producto ya tiene atributos (`asignados`) hay
 * que elegir una opción de cada uno; si no, se puede escoger uno de los de la empresa.
 */
export async function opcionesDeExistencia(db: Consulta, empresaId: number, productoId: number) {
  const atributos = await db.query(
    `SELECT a.id_atributo::int AS id, a.nombre,
            (EXISTS (SELECT 1 FROM public.producto_atributo pa
                      WHERE pa.producto_id = $2 AND pa.atributo_id = a.id_atributo AND pa.estado = 'activo')) AS asignado,
            COALESCE((SELECT JSON_AGG(JSON_BUILD_OBJECT('id', c.id_atributo_componente::int, 'nombre', c.nombre)
                             ORDER BY c.orden, c.id_atributo_componente)
                        FROM public.atributo_componente c
                       WHERE c.atributo_id = a.id_atributo AND c.estado = 'activo'), '[]'::json) AS componentes
       FROM public.atributo a
      WHERE a.empresa_id = $1 AND a.estado = 'activo' AND a.genera_variante
      ORDER BY a.nombre`,
    [empresaId, productoId],
  );
  const enUso = new Set((await db.query(SQL_ATRIBUTOS_EN_USO, [productoId])).map((f: any) => Number(f.id)));
  const variantes = await db.query(SQL_VARIANTES_PRODUCTO, [productoId]);
  // Manda lo que ya usan las variantes; si aún no hay, los atributos asociados al producto.
  const propios = atributos.filter((a: any) => (enUso.size ? enUso.has(a.id) : a.asignado));
  return {
    asignados: propios.length > 0,
    atributos: (propios.length ? propios : atributos).map(({ id, nombre, componentes }: any) => ({ id, nombre, componentes })),
    variantes,
  };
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
  const elegidos: { id: number; nombre: string; atributo_id: number }[] = await em.query(
    `SELECT c.id_atributo_componente::int AS id, c.nombre, c.atributo_id::int AS atributo_id
       FROM public.atributo_componente c
       JOIN public.atributo a ON a.id_atributo = c.atributo_id
      WHERE c.id_atributo_componente = ANY($1) AND c.empresa_id = $2 AND c.estado = 'activo' AND a.estado = 'activo'
      ORDER BY c.atributo_id`,
    [ids, empresaId],
  );
  const atributos = new Set(elegidos.map((c) => c.atributo_id));
  if (!producto || elegidos.length !== ids.length || atributos.size !== elegidos.length) {
    throw new BadRequestException('Elige una sola opción válida por cada atributo.');
  }
  const enUso = await em.query(SQL_ATRIBUTOS_EN_USO, [productoId]);
  if (enUso.length && (enUso.length !== atributos.size || enUso.some((f: any) => !atributos.has(Number(f.id))))) {
    throw new BadRequestException('Elige una opción de cada atributo que ya usa este producto.');
  }

  for (const c of elegidos) await asociar(em, productoId, c.atributo_id, c.id);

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

async function asociar(em: Consulta, productoId: number, atributoId: number, componenteId: number) {
  const [asociado] = await em.query(
    `INSERT INTO public.producto_atributo (producto_id, atributo_id, estado) VALUES ($1, $2, 'activo')
     ON CONFLICT (producto_id, atributo_id) DO UPDATE SET estado = 'activo'
     RETURNING id_producto_atributo AS id`,
    [productoId, atributoId],
  );
  await em.query(
    `INSERT INTO public.producto_atributo_componente (producto_atributo_id, atributo_componente_id, estado)
     VALUES ($1, $2, 'activo')
     ON CONFLICT (producto_atributo_id, atributo_componente_id) DO UPDATE SET estado = 'activo'`,
    [asociado.id, componenteId],
  );
}
