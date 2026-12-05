import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/**
 * Reserva de inventario de los pedidos creados desde el CRM. Solo esos pedidos llevan la marca en
 * su historial; los demás nunca reservaron, así que no se les libera ni descuenta nada.
 */
export const MARCA_RESERVA = 'Pedido creado desde el CRM · inventario reservado';

const ESTADOS_DE_CIERRE = ['entregado', 'cancelado'];

type FilaInventario = {
  id_inventario: string;
  producto_variante_id?: string | null;
  existencia: number;
  reservado: number;
};

/** Bloquea el inventario del producto; si se lleva por variante, devuelve solo las filas de la pedida. */
async function bloquearFilas(
  em: EntityManager,
  empresaId: number,
  productoId: number,
  varianteId: number | null,
): Promise<FilaInventario[]> {
  const filas: FilaInventario[] = await em.query(
    `SELECT id_inventario, producto_variante_id, existencia, reservado FROM public.inventario
      WHERE empresa_id = $1 AND producto_id = $2
      ORDER BY id_inventario ASC
      FOR UPDATE`,
    [empresaId, productoId],
  );
  if (!varianteId || !filas.some((f) => f.producto_variante_id)) return filas;
  return filas.filter((f) => Number(f.producto_variante_id) === varianteId);
}

/** Reserva `cantidad` unidades repartidas entre las filas del producto, sin permitir sobreventa. */
export async function reservarStock(
  em: EntityManager,
  empresaId: number,
  producto: { id: number; nombre: string },
  cantidad: number,
  varianteId: number | null = null,
) {
  const filas = await bloquearFilas(em, empresaId, producto.id, varianteId);
  const disponible = filas.reduce((s, f) => s + Math.max(0, Number(f.existencia) - Number(f.reservado)), 0);
  if (cantidad > disponible) {
    throw new BadRequestException(`Stock insuficiente de "${producto.nombre}": quedan ${disponible} und.`);
  }

  let pendiente = cantidad;
  for (const fila of filas) {
    const toma = Math.min(pendiente, Math.max(0, Number(fila.existencia) - Number(fila.reservado)));
    if (toma === 0) continue;
    await em.query(
      `UPDATE public.inventario SET reservado = reservado + $1, updated_at = now() WHERE id_inventario = $2`,
      [toma, fila.id_inventario],
    );
    pendiente -= toma;
    if (pendiente === 0) break;
  }
}

/**
 * Cierra la reserva cuando el pedido se entrega (sale de la existencia) o se cancela (se libera).
 * Un pedido cerrado con reserva no puede reabrirse, porque su stock ya se movió.
 */
export async function liquidarReserva(
  em: EntityManager,
  empresaId: number,
  pedidoId: number,
  estadoAnterior: string,
  estadoNuevo: string,
) {
  const veniaCerrado = ESTADOS_DE_CIERRE.includes(estadoAnterior);
  if (!veniaCerrado && !ESTADOS_DE_CIERRE.includes(estadoNuevo)) return;

  const marca = await em.query(
    `SELECT 1 FROM public.pedido_estado WHERE pedido_id = $1 AND comentario = $2 LIMIT 1`,
    [pedidoId, MARCA_RESERVA],
  );
  if (!marca?.length) return;
  if (veniaCerrado) {
    throw new BadRequestException(`Un pedido ${estadoAnterior} ya no puede cambiar de estado.`);
  }

  const lineas = await em.query(
    `SELECT d.producto_id, v.id_producto_variante AS variante_id, SUM(d.cantidad)::int AS cantidad
       FROM public.pedido_detalle d
       JOIN public.producto p ON p.id_producto = d.producto_id
       LEFT JOIN public.producto_variante v ON v.producto_id = d.producto_id
        AND RIGHT(d.nota, LENGTH('SKU: ' || COALESCE(NULLIF(v.sku, ''), '#' || v.id_producto_variante)))
            = 'SKU: ' || COALESCE(NULLIF(v.sku, ''), '#' || v.id_producto_variante)
      WHERE d.pedido_id = $1 AND p.maneja_inventario
      GROUP BY d.producto_id, v.id_producto_variante
      ORDER BY d.producto_id, v.id_producto_variante`,
    [pedidoId],
  );

  const sale = estadoNuevo === 'entregado' ? 1 : 0;
  for (const linea of lineas) {
    let pendiente = Number(linea.cantidad);
    const varianteId = linea.variante_id ? Number(linea.variante_id) : null;
    for (const fila of await bloquearFilas(em, empresaId, Number(linea.producto_id), varianteId)) {
      const toma = Math.min(pendiente, Number(fila.reservado));
      if (toma === 0) continue;
      await em.query(
        `UPDATE public.inventario
            SET reservado = reservado - $1, existencia = existencia - $2, updated_at = now()
          WHERE id_inventario = $3`,
        [toma, toma * sale, fila.id_inventario],
      );
      pendiente -= toma;
      if (pendiente === 0) break;
    }
  }
}
