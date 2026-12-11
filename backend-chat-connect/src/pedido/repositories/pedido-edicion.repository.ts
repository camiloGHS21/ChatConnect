import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SQL_ATRIBUTOS, SQL_VARIANTES, mapearAtributos, redondear } from './venta-opciones.helper.js';

const ESTADOS_EDITABLES = ['borrador', 'pendiente', 'confirmado'];
const DOCUMENTO_CONSUMIDOR_FINAL = '222222222222';

/**
 * ============================================================================
 * REPOSITORIO DE EDICIÓN (Controller ──► Repository ──► PostgreSQL)
 * ============================================================================
 * Devuelve un borrador o pedido confirmado con la forma que usa el punto de venta
 * (productos, variante y opciones elegidas) para poder reabrirlo y editarlo.
 */
@Injectable()
export class PedidoEdicionRepository {
  constructor(private readonly dataSource: DataSource) {}

  async obtener(id: number, empresaId: number) {
    const [pedido] = await this.dataSource.query(
      `SELECT p.id_pedido, p.numero_pedido, p.estado, p.tercero_id, p.tipo_entrega, p.direccion_entrega,
              p.subtotal, p.descuento, p.nota, t.numero_documento
         FROM public.pedido p
         LEFT JOIN public.tercero t ON t.id_tercero = p.tercero_id
        WHERE p.id_pedido = $1 AND p.empresa_id = $2`,
      [id, empresaId],
    );
    if (!pedido) throw new NotFoundException(`Pedido #${id} no encontrado en la empresa ${empresaId}`);
    if (!ESTADOS_EDITABLES.includes(pedido.estado)) {
      throw new BadRequestException('Solo se pueden editar borradores y pedidos confirmados.');
    }

    const detalles = await this.dataSource.query(
      `SELECT d.producto_id, d.cantidad, d.nota FROM public.pedido_detalle d
        WHERE d.pedido_id = $1 ORDER BY d.id_pedido_detalle`,
      [id],
    );

    const items = [];
    for (const d of detalles) {
      const opciones = await this.opcionesDe(empresaId, Number(d.producto_id), d.nota);
      items.push({ producto_id: Number(d.producto_id), cantidad: Number(d.cantidad), ...opciones });
    }

    const subtotal = Number(pedido.subtotal || 0);
    return {
      id: Number(pedido.id_pedido),
      numero_pedido: pedido.numero_pedido,
      estado: pedido.estado,
      cliente_id: pedido.numero_documento === DOCUMENTO_CONSUMIDOR_FINAL ? null : Number(pedido.tercero_id),
      tipo_entrega: pedido.tipo_entrega === 'domicilio' ? 'domicilio' : 'tienda',
      direccion_entrega: pedido.direccion_entrega || '',
      descuento_porcentaje: subtotal > 0 ? redondear((Number(pedido.descuento || 0) / subtotal) * 100) : 0,
      nota: pedido.nota || '',
      items,
    };
  }

  /** La nota de la línea («Atributo: opción · SKU: x») dice qué variante y opciones se eligieron. */
  private async opcionesDe(empresaId: number, productoId: number, nota: string | null) {
    const vacio = { variante_id: null as number | null, componentes: [] as number[] };
    if (!nota) return vacio;
    const [producto] = await this.dataSource.query(
      `SELECT (${SQL_ATRIBUTOS}) AS atributos, (${SQL_VARIANTES}) AS variantes
         FROM public.producto p WHERE p.id_producto = $1 AND p.empresa_id = $2`,
      [productoId, empresaId],
    );
    if (!producto) return vacio;

    const partes = nota.split(' · ');
    const sku = partes.find((p) => p.startsWith('SKU: '))?.slice(5);
    const variante = (producto.variantes || []).find((v: any) => (v.sku || `#${v.id}`) === sku) || null;
    const deVariante = new Set<number>((variante?.componentes || []).map(Number));

    const componentes: number[] = [];
    for (const atributo of mapearAtributos(producto.atributos)) {
      const parte = partes.find((p) => p.startsWith(`${atributo.nombre}: `));
      if (!parte) continue;
      const nombres = parte.slice(atributo.nombre.length + 2).split(', ');
      for (const c of atributo.componentes) {
        if (nombres.includes(c.nombre) && !deVariante.has(c.id)) componentes.push(c.id);
      }
    }
    return { variante_id: variante ? Number(variante.id) : null, componentes };
  }
}
