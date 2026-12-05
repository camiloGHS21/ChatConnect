import { BadRequestException } from '@nestjs/common';
import type { QueryRunner } from 'typeorm';
import type { VarianteItemDto } from '../dto/create-producto.dto.js';

/**
 * Sincroniza las variantes al editar un producto. Las que se mantienen conservan su id, porque el
 * inventario apunta a él. Las que salen del formulario se borran solo si no tienen unidades; si las
 * tienen, quedan inactivas. Las existencias nunca se crean ni se modifican aquí.
 */

interface VarianteActual {
  id: number;
  sku: string;
  componentes: string;
  existencia: number;
  reservado: number;
}

const idsComponentes = (componentes: any[] | undefined): number[] =>
  (Array.isArray(componentes) ? componentes : [])
    .map((c) => Number(c.componenteId || c.id_atributo_componente || c.comp_id || c.id))
    .filter((id) => id > 0);

const firma = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b).join(',');

async function cargarVariantes(queryRunner: QueryRunner, productoId: number): Promise<VarianteActual[]> {
  // Se bloquea el inventario para que un pedido no reserve unidades mientras se decide qué conservar.
  await queryRunner.query(`SELECT id_inventario FROM public.inventario WHERE producto_id = $1 FOR UPDATE;`, [
    productoId,
  ]);
  const filas = await queryRunner.query(
    `SELECT pv.id_producto_variante AS id, pv.sku,
            ARRAY(SELECT vc.atributo_componente_id FROM public.variante_componente vc
                   WHERE vc.producto_variante_id = pv.id_producto_variante) AS componentes,
            COALESCE((SELECT SUM(i.existencia) FROM public.inventario i
                       WHERE i.producto_variante_id = pv.id_producto_variante), 0) AS existencia,
            COALESCE((SELECT SUM(i.reservado) FROM public.inventario i
                       WHERE i.producto_variante_id = pv.id_producto_variante), 0) AS reservado
       FROM public.producto_variante pv
      WHERE pv.producto_id = $1
      ORDER BY pv.id_producto_variante;`,
    [productoId],
  );
  return filas.map((f: any) => ({
    id: Number(f.id),
    sku: f.sku || '',
    componentes: firma((f.componentes || []).map(Number)),
    existencia: Number(f.existencia || 0),
    reservado: Number(f.reservado || 0),
  }));
}

/**
 * Relaciona cada variante recibida con una existente: primero por SKU y luego por la misma
 * combinación de componentes. El `id` del formulario no sirve porque al regenerar es consecutivo.
 */
function emparejar(recibidas: VarianteItemDto[], actuales: VarianteActual[]) {
  const libres = new Set(actuales);
  const parejas = recibidas.map((dto) => ({ dto, actual: undefined as VarianteActual | undefined }));
  const asignar = (coincide: (a: VarianteActual, dto: VarianteItemDto) => boolean) => {
    for (const pareja of parejas) {
      if (pareja.actual) continue;
      const actual = [...libres].find((a) => coincide(a, pareja.dto));
      if (actual) {
        pareja.actual = actual;
        libres.delete(actual);
      }
    }
  };
  asignar((a, dto) => a.sku === dto.sku!.trim());
  asignar((a, dto) => a.componentes !== '' && a.componentes === firma(idsComponentes(dto.componentes)));
  return { parejas, sobrantes: [...libres] };
}

async function retirar(queryRunner: QueryRunner, variante: VarianteActual) {
  if (variante.existencia > 0 || variante.reservado > 0) {
    await queryRunner.query(
      `UPDATE public.producto_variante SET estado = 'inactivo', updated_at = NOW() WHERE id_producto_variante = $1;`,
      [variante.id],
    );
    return;
  }
  await queryRunner.query(`DELETE FROM public.inventario WHERE producto_variante_id = $1;`, [variante.id]);
  await queryRunner.query(`DELETE FROM public.variante_componente WHERE producto_variante_id = $1;`, [variante.id]);
  await queryRunner.query(`DELETE FROM public.producto_variante WHERE id_producto_variante = $1;`, [variante.id]);
}

async function guardarComponentes(queryRunner: QueryRunner, varianteId: number, componentes: any[] | undefined) {
  for (const componenteId of idsComponentes(componentes)) {
    await queryRunner.query(
      `INSERT INTO public.variante_componente (producto_variante_id, atributo_componente_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING;`,
      [varianteId, componenteId],
    );
  }
}

export async function sincronizarVariantes(
  queryRunner: QueryRunner,
  productoId: number,
  variantes: VarianteItemDto[],
  precioPorDefecto: number,
) {
  const actuales = await cargarVariantes(queryRunner, productoId);
  const { parejas, sobrantes } = emparejar(variantes.filter((v) => v.sku?.trim()), actuales);

  // Los pedidos sin entregar identifican su reserva por el SKU.
  for (const { dto, actual } of parejas) {
    if (actual && actual.reservado > 0 && actual.sku && actual.sku !== dto.sku!.trim()) {
      throw new BadRequestException(
        `No se puede cambiar el SKU ${actual.sku}: tiene unidades reservadas en pedidos sin entregar`,
      );
    }
  }

  for (const variante of sobrantes) await retirar(queryRunner, variante);

  // Se liberan los códigos de barras antes de reasignarlos para que un intercambio no choque.
  const conservadas = parejas.flatMap((p) => (p.actual ? [p.actual.id] : []));
  const codigos = parejas.flatMap((p) => (p.dto.codigo_barras ? [p.dto.codigo_barras] : []));
  if (actuales.length > 0) {
    await queryRunner.query(
      `UPDATE public.producto_variante SET codigo_barras = NULL
        WHERE producto_id = $1 AND (id_producto_variante = ANY($2) OR codigo_barras = ANY($3));`,
      [productoId, conservadas, codigos],
    );
  }

  for (const { dto, actual } of parejas) {
    const valores = [
      dto.sku!.trim(),
      dto.codigo_barras || null,
      dto.referencia || null,
      Number(dto.precio) || precioPorDefecto,
      dto.estado || 'activo',
    ];
    if (actual) {
      await queryRunner.query(
        `UPDATE public.producto_variante
            SET sku = $2, codigo_barras = $3, referencia = $4, precio = $5, estado = $6, updated_at = NOW()
          WHERE id_producto_variante = $1;`,
        [actual.id, ...valores],
      );
      if (!Array.isArray(dto.componentes)) continue;
      await queryRunner.query(`DELETE FROM public.variante_componente WHERE producto_variante_id = $1;`, [actual.id]);
      await guardarComponentes(queryRunner, actual.id, dto.componentes);
    } else {
      const [nueva] = await queryRunner.query(
        `INSERT INTO public.producto_variante (producto_id, sku, codigo_barras, referencia, precio, estado)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id_producto_variante;`,
        [productoId, ...valores],
      );
      if (nueva?.id_producto_variante) {
        await guardarComponentes(queryRunner, nueva.id_producto_variante, dto.componentes);
      }
    }
  }
}
