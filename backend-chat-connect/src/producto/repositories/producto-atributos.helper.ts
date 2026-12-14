import { BadRequestException } from '@nestjs/common';
import type { QueryRunner } from 'typeorm';
import type { AtributoAsignadoDto, VarianteItemDto } from '../dto/create-producto.dto.js';

// Los atributos son de la empresa: cualquier producto puede asociarlos.

type Entrada = {
  atributos_asignados?: AtributoAsignadoDto[];
  atributos_desasociados?: AtributoAsignadoDto[];
  variantes?: VarianteItemDto[];
};

export async function validarAtributosProducto(db: QueryRunner, empresaId: number, dto: Entrada) {
  const asignados = dto.atributos_asignados || [];
  const separados = dto.atributos_desasociados || [];
  const variantes = (dto.variantes || []).flatMap(v => v.componentes || [])
    .map(c => Number(c.componenteId || c.id_atributo_componente || c.comp_id || c.id)).filter(Boolean);
  if (!asignados.length && !separados.length && !variantes.length) return;

  const filas: { id: string; componente: string | null }[] = await db.query(
    `SELECT a.id_atributo AS id, c.id_atributo_componente AS componente
       FROM public.atributo a
       LEFT JOIN public.atributo_componente c ON c.atributo_id = a.id_atributo AND c.estado = 'activo'
      WHERE a.empresa_id = $1 AND a.estado = 'activo'
      FOR SHARE OF a`, [empresaId],
  );
  const atributos = new Set(filas.map(f => Number(f.id)));
  const opciones = new Map(filas.filter(f => f.componente).map(f => [Number(f.componente), Number(f.id)]));
  const seleccionados = new Set<number>();
  const vistos = new Set<number>();
  for (const attr of [...asignados, ...separados]) {
    const id = Number(attr.id_atributo);
    if (vistos.has(id)) throw new BadRequestException('El atributo está repetido.');
    vistos.add(id);
    if (!atributos.has(id)) throw new BadRequestException('El atributo no existe o fue eliminado.');
  }
  for (const attr of asignados) {
    for (const valor of attr.componentes_seleccionados || []) {
      if (opciones.get(Number(valor)) !== Number(attr.id_atributo)) {
        throw new BadRequestException('Opción ajena al atributo.');
      }
      seleccionados.add(Number(valor));
    }
  }
  if (variantes.some(c => !opciones.has(c) || (dto.atributos_asignados && !seleccionados.has(c)))) {
    throw new BadRequestException('La variante contiene opciones que el producto no tiene seleccionadas.');
  }
}

/** La asociación conserva sus opciones mientras está inactiva, para poder volver a activarla. */
export async function guardarAtributosProducto(db: QueryRunner, productoId: number, dto: Entrada) {
  const activos = dto.atributos_asignados || [];
  const separados = dto.atributos_desasociados || [];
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
        // Una opción eliminada después de desasociar ya no se vuelve a guardar.
        await db.query(
          `INSERT INTO public.producto_atributo_componente (producto_atributo_id, atributo_componente_id, orden, estado)
           SELECT $1, $2, $3, 'activo' WHERE EXISTS (SELECT 1 FROM public.atributo_componente
              WHERE id_atributo_componente = $2 AND atributo_id = $4 AND estado = 'activo')`,
          [asociacion, opcion, indice + 1, Number(attr.id_atributo)],
        );
      }
    }
  }
}
