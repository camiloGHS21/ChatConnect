import { BadRequestException } from '@nestjs/common';
import { Raw, type QueryRunner } from 'typeorm';
import type { AtributoAsignadoDto, VarianteItemDto } from '../dto/create-producto.dto.js';

export type Alcance = { producto_id?: number | string; borrador_id?: string };

export function alcance(datos: Alcance) {
  const productoId = Number(datos.producto_id);
  if (Number.isSafeInteger(productoId) && productoId > 0 && !datos.borrador_id) return { productoId };
  if (!datos.producto_id && /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(datos.borrador_id || '')) {
    return { borradorId: datos.borrador_id };
  }
  throw new BadRequestException('Indica el producto o el borrador del atributo.');
}

// Una relación inactiva conserva el acceso desde el editor de este producto, no desde inventario.
export function filtroAtributo(datos: Alcance) {
  const { productoId, borradorId } = alcance(datos);
  if (!productoId) return { borradorId };
  return { id: Raw(col => `(${col} IN (
    SELECT a.id_atributo FROM public.atributo a WHERE a.producto_id = :producto
    UNION SELECT pa.atributo_id FROM public.producto_atributo pa
      JOIN public.atributo a ON a.id_atributo = pa.atributo_id
     WHERE pa.producto_id = :producto
       AND a.producto_id IS NULL AND a.borrador_id IS NULL
  ))`, { producto: productoId }) };
}

export function filtroComponente(datos: Alcance) {
  const { productoId, borradorId } = alcance(datos);
  return Raw(col => `${col} IN (
    SELECT c.id_atributo_componente FROM public.atributo_componente c
    JOIN public.atributo a ON a.id_atributo = c.atributo_id
    WHERE a.estado = 'activo' AND ${productoId ? `(a.producto_id = :producto OR
      (a.producto_id IS NULL AND a.borrador_id IS NULL AND EXISTS (
        SELECT 1 FROM public.producto_atributo pa
        JOIN public.producto_atributo_componente pac ON pac.producto_atributo_id = pa.id_producto_atributo
        WHERE pa.producto_id = :producto AND pa.atributo_id = a.id_atributo
          AND pac.estado = 'activo' AND pac.atributo_componente_id = c.id_atributo_componente)))`
      : 'a.borrador_id = :borrador'}
  )`, { producto: productoId, borrador: borradorId });
}

type Entrada = {
  atributos_asignados?: AtributoAsignadoDto[];
  atributos_desasociados?: AtributoAsignadoDto[];
  variantes?: VarianteItemDto[];
  atributos_eliminados?: number[];
};

export async function validarAtributosProducto(
  db: QueryRunner, empresaId: number, productoId: number, dto: Entrada,
) {
  const asignados = dto.atributos_asignados || [];
  const separados = dto.atributos_desasociados || [];
  const eliminados = dto.atributos_eliminados || [];
  const variantes = (dto.variantes || []).flatMap(v => v.componentes || [])
    .map(c => Number(c.componenteId || c.id_atributo_componente || c.comp_id || c.id)).filter(Boolean);
  if (!asignados.length && !separados.length && !eliminados.length && !variantes.length) return;

  const filas: { id: string; componente: string | null }[] = await db.query(
    `SELECT a.id_atributo AS id, c.id_atributo_componente AS componente
       FROM public.atributo a
       LEFT JOIN public.producto_atributo pa ON pa.atributo_id = a.id_atributo
         AND pa.producto_id = $2
       LEFT JOIN public.atributo_componente c ON c.atributo_id = a.id_atributo AND c.estado = 'activo'
         AND (a.producto_id = $2 OR EXISTS (
           SELECT 1 FROM public.producto_atributo_componente pac
           WHERE pac.producto_atributo_id = pa.id_producto_atributo AND pac.estado = 'activo'
             AND pac.atributo_componente_id = c.id_atributo_componente))
      WHERE a.empresa_id = $1 AND a.estado = 'activo' AND (a.producto_id = $2 OR
        (a.producto_id IS NULL AND a.borrador_id IS NULL AND pa.id_producto_atributo IS NOT NULL))
      FOR UPDATE OF a`, [empresaId, productoId],
  );
  const propios = new Set(filas.map(f => Number(f.id)));
  const opciones = new Map(filas.filter(f => f.componente).map(f => [Number(f.componente), Number(f.id)]));
  const seleccionados = new Set<number>();
  const vistos = new Set<number>();
  const activos = new Set(asignados.map(a => Number(a.id_atributo)));
  for (const attr of [...asignados, ...separados]) {
    const id = Number(attr.id_atributo);
    if (vistos.has(id)) throw new BadRequestException('El atributo está repetido.');
    vistos.add(id);
    if (!propios.has(id) || eliminados.includes(id)) throw new BadRequestException('Atributo ajeno al producto.');
    for (const valor of attr.componentes_seleccionados || []) {
      if (opciones.get(Number(valor)) !== id) throw new BadRequestException('Opción ajena al atributo.');
      if (activos.has(id)) seleccionados.add(Number(valor));
    }
  }
  if (variantes.some(c => !opciones.has(c) || (dto.atributos_asignados && !seleccionados.has(c)))) {
    throw new BadRequestException('La variante contiene opciones ajenas al producto.');
  }
  if (!eliminados.length) return;
  if (!dto.atributos_asignados || !dto.variantes || eliminados.some(id => !propios.has(id))) {
    throw new BadRequestException('No se puede eliminar ese atributo.');
  }
  const ocupadas = await db.query(
    `SELECT 1 FROM public.producto_variante pv
       JOIN public.variante_componente vc ON vc.producto_variante_id = pv.id_producto_variante
       JOIN public.atributo_componente ac ON ac.id_atributo_componente = vc.atributo_componente_id
       JOIN public.inventario i ON i.producto_variante_id = pv.id_producto_variante
      WHERE pv.producto_id = $1 AND ac.atributo_id = ANY($2) AND (i.existencia > 0 OR i.reservado > 0)
      LIMIT 1 FOR UPDATE OF i`, [productoId, eliminados],
  );
  if (ocupadas.length) throw new BadRequestException('El atributo tiene existencias o reservas. Revisa el inventario antes de eliminarlo.');
  // Las asociaciones antiguas compartidas se quitan de este producto sin tocar el registro común.
  await db.query(
    `UPDATE public.atributo SET estado = 'inactivo', updated_at = now()
      WHERE empresa_id = $1 AND producto_id = $2 AND id_atributo = ANY($3)`,
    [empresaId, productoId, eliminados],
  );
}

/** La asociación conserva sus opciones mientras está inactiva. Solo Eliminar borra el vínculo. */
export async function guardarAtributosProducto(db: QueryRunner, productoId: number, dto: Entrada) {
  const activos = dto.atributos_asignados || [];
  const separados = dto.atributos_desasociados || [];
  const eliminados = dto.atributos_eliminados || [];
  if (eliminados.length) {
    await db.query(
      'DELETE FROM public.producto_atributo WHERE producto_id = $1 AND atributo_id = ANY($2)',
      [productoId, eliminados],
    );
  }
  for (const [estado, grupo] of [['activo', activos], ['inactivo', separados]] as const) {
    for (const attr of grupo) {
      const [fila] = await db.query(
        `INSERT INTO public.producto_atributo (producto_id, atributo_id, obligatorio, orden, estado)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (producto_id, atributo_id) DO UPDATE SET
           obligatorio = EXCLUDED.obligatorio, orden = EXCLUDED.orden, estado = EXCLUDED.estado, updated_at = now()
         RETURNING id_producto_atributo`,
        [productoId, Number(attr.id_atributo), Boolean(attr.obligatorio), Number(attr.orden) || 1, estado],
      );
      const asociacion = fila.id_producto_atributo;
      await db.query('DELETE FROM public.producto_atributo_componente WHERE producto_atributo_id = $1', [asociacion]);
      const opciones = [...new Set((attr.componentes_seleccionados || []).map(Number))];
      for (const [indice, opcion] of opciones.entries()) {
        await db.query(
          `INSERT INTO public.producto_atributo_componente (producto_atributo_id, atributo_componente_id, orden, estado)
           VALUES ($1, $2, $3, 'activo')`,
          [asociacion, opcion, indice + 1],
        );
      }
    }
  }
}
