import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { CrearPedidoDto } from '../dto/crear-pedido.dto.js';
import { MARCA_RESERVA, liquidarReserva, reservarStock } from './pedido-inventario.helper.js';
import {
  SQL_ATRIBUTOS,
  SQL_IMPUESTOS,
  SQL_VARIANTES,
  mapearAtributos,
  mapearImpuestos,
  precioBaseVariante,
  redondear,
  resolverOpciones,
} from './venta-opciones.helper.js';

const DOCUMENTO_CONSUMIDOR_FINAL = '222222222222';
export const MARCA_BORRADOR = 'Borrador guardado desde el CRM · sin reservar inventario';
const MARCA_EDICION = 'Pedido editado desde el CRM';
const ESTADOS_EDITABLES = ['borrador', 'pendiente', 'confirmado'];

type Pedida = { productoId: number; varianteId: number | null; componentes: number[]; cantidad: number };

/**
 * ============================================================================
 * REPOSITORIO DE VENTA (Controller ──► Repository ──► PostgreSQL)
 * ============================================================================
 * Creación y edición de pedidos desde el CRM con reserva atómica de inventario.
 * Un borrador no reserva inventario ni cambia de estado; se reserva al confirmarlo.
 * Precios e impuestos se calculan siempre aquí, nunca se toman del cliente.
 */
@Injectable()
export class PedidoVentaRepository {
  constructor(private readonly dataSource: DataSource) {}

  /** Crea el pedido, sus líneas, impuestos, historial y la reserva en una sola transacción. */
  async crear(dto: CrearPedidoDto, empresaId: number): Promise<number> {
    return this.guardar(dto, empresaId, null);
  }

  /** Reemplaza el contenido de un borrador o pedido confirmado: libera su reserva y reserva de nuevo. */
  async actualizar(pedidoId: number, dto: CrearPedidoDto, empresaId: number): Promise<number> {
    return this.guardar(dto, empresaId, pedidoId);
  }

  private async guardar(dto: CrearPedidoDto, empresaId: number, pedidoId: number | null): Promise<number> {
    const pedidas = this.agruparItems(dto);
    const porcentajeDescuento = Number(dto.descuento_porcentaje || 0);
    if (!Number.isFinite(porcentajeDescuento) || porcentajeDescuento < 0 || porcentajeDescuento > 100) {
      throw new BadRequestException('El descuento debe estar entre 0 y 100 %.');
    }
    const estado = dto.estado || 'pendiente';
    if (estado !== 'pendiente' && estado !== 'confirmado' && estado !== 'borrador') {
      throw new BadRequestException(`Estado inicial inválido: ${estado}`);
    }
    const reservar = estado !== 'borrador';
    const tipoEntrega = dto.tipo_entrega === 'domicilio' ? 'domicilio' : 'tienda';
    const direccion = tipoEntrega === 'domicilio' ? (dto.direccion_entrega || '').trim() : '';
    if (tipoEntrega === 'domicilio' && !direccion) {
      throw new BadRequestException('La dirección es obligatoria para entregas a domicilio.');
    }

    return this.dataSource.transaction(async (em) => {
      if (pedidoId) await this.vaciarParaEditar(em, empresaId, pedidoId, estado);
      const terceroId = await this.resolverCliente(em, empresaId, dto.cliente_id);
      const lineas = [];

      // Orden fijo por producto: dos ventas simultáneas bloquean en la misma secuencia.
      for (const pedida of pedidas) {
        lineas.push(await this.prepararLinea(em, empresaId, pedida, porcentajeDescuento, reservar));
      }

      const subtotal = redondear(lineas.reduce((s, l) => s + l.bruto, 0));
      const descuento = redondear(lineas.reduce((s, l) => s + l.descuento, 0));
      const impuesto = redondear(lineas.reduce((s, l) => s + l.impuesto, 0));

      const totales = [
        terceroId, tipoEntrega, direccion || null, subtotal, descuento, impuesto,
        redondear(subtotal - descuento + impuesto), estado, (dto.nota || '').trim() || null,
      ];
      let id = pedidoId;
      if (id) {
        await em.query(
          `UPDATE public.pedido SET tercero_id = $3, tipo_entrega = $4, direccion_entrega = $5, subtotal = $6,
                  descuento = $7, impuesto = $8, total = $9, estado = $10, nota = $11, updated_at = now()
            WHERE id_pedido = $1 AND empresa_id = $2`,
          [id, empresaId, ...totales],
        );
      } else {
        // `numero_pedido` lo asigna el disparador trg_asignar_numero_pedido.
        const [pedido] = await em.query(
          `INSERT INTO public.pedido (empresa_id, tercero_id, numero_pedido, tipo_entrega, direccion_entrega,
                                      subtotal, descuento, impuesto, envio, total, estado, nota)
           VALUES ($1, $2, '', $3, $4, $5, $6, $7, 0, $8, $9, $10)
           RETURNING id_pedido`,
          [empresaId, ...totales],
        );
        id = Number(pedido.id_pedido);
      }

      for (const linea of lineas) {
        const [detalle] = await em.query(
          `INSERT INTO public.pedido_detalle (pedido_id, producto_id, cantidad, precio_unitario, descuento, impuesto, total, nota)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id_pedido_detalle`,
          [id, linea.productoId, linea.cantidad, linea.precio, linea.descuento, linea.impuesto,
            redondear(linea.bruto - linea.descuento + linea.impuesto), linea.nota],
        );
        for (const imp of linea.impuestos) {
          await em.query(
            `INSERT INTO public.pedido_detalle_impuesto
               (pedido_detalle_id, impuesto_id, nombre_impuesto, tipo, porcentaje, valor_fijo, base_impuesto, valor_impuesto)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [detalle.id_pedido_detalle, imp.id, imp.nombre, imp.porcentaje ? 'PORCENTAJE' : 'VALOR',
              imp.porcentaje || null, imp.valor_fijo || null, imp.base, imp.valor],
          );
        }
      }

      await em.query(
        `INSERT INTO public.pedido_estado (pedido_id, estado, comentario) VALUES ($1, $2, $3)`,
        [id, estado, reservar ? MARCA_RESERVA : MARCA_BORRADOR],
      );
      if (pedidoId) {
        await em.query(`INSERT INTO public.pedido_estado (pedido_id, estado, comentario) VALUES ($1, $2, $3)`, [id, estado, MARCA_EDICION]);
      }
      return id;
    });
  }

  /** Bloquea el pedido, valida que aún se pueda editar, libera su reserva y borra sus líneas. */
  private async vaciarParaEditar(em: EntityManager, empresaId: number, pedidoId: number, estadoNuevo: string) {
    const [actual] = await em.query(
      `SELECT estado FROM public.pedido WHERE id_pedido = $1 AND empresa_id = $2 FOR UPDATE`,
      [pedidoId, empresaId],
    );
    if (!actual) throw new NotFoundException(`Pedido #${pedidoId} no encontrado en la empresa ${empresaId}`);
    if (!ESTADOS_EDITABLES.includes(actual.estado)) {
      throw new BadRequestException('Solo se pueden editar borradores y pedidos confirmados.');
    }
    if (actual.estado !== 'borrador' && estadoNuevo === 'borrador') {
      throw new BadRequestException('Un pedido confirmado no vuelve a borrador.');
    }
    await liquidarReserva(em, empresaId, pedidoId, actual.estado, 'cancelado');
    await em.query(`DELETE FROM public.pedido_detalle WHERE pedido_id = $1`, [pedidoId]);
  }

  /** Une las líneas idénticas (mismo producto, variante y opciones) y las ordena por producto. */
  private agruparItems(dto: CrearPedidoDto): Pedida[] {
    if (!Array.isArray(dto?.items) || dto.items.length === 0) {
      throw new BadRequestException('El pedido debe tener al menos un producto.');
    }
    const grupos = new Map<string, Pedida>();
    for (const item of dto.items) {
      const productoId = Number(item?.producto_id);
      const cantidad = Number(item?.cantidad);
      if (!Number.isInteger(productoId) || productoId <= 0 || !Number.isInteger(cantidad) || cantidad <= 0) {
        throw new BadRequestException('Cada producto necesita un identificador y una cantidad entera mayor que cero.');
      }
      const varianteId = item.variante_id ? Number(item.variante_id) : null;
      const componentes = [...new Set((item.componentes || []).map(Number))].sort((a, b) => a - b);
      const clave = `${productoId}|${varianteId}|${componentes.join(',')}`;
      const grupo = grupos.get(clave);
      if (grupo) grupo.cantidad += cantidad;
      else grupos.set(clave, { productoId, varianteId, componentes, cantidad });
    }
    return [...grupos.values()].sort((a, b) => a.productoId - b.productoId || (a.varianteId || 0) - (b.varianteId || 0));
  }

  /** Lee el producto, valida sus opciones, reserva el stock y liquida la línea con precios de la base. */
  private async prepararLinea(em: EntityManager, empresaId: number, pedida: Pedida, porcentajeDescuento: number, reservar: boolean) {
    const { productoId, cantidad } = pedida;
    const [producto] = await em.query(
      `SELECT p.id_producto, p.nombre, p.precio_base, p.maneja_inventario,
              (${SQL_IMPUESTOS}) AS impuestos, (${SQL_ATRIBUTOS}) AS atributos, (${SQL_VARIANTES}) AS variantes
         FROM public.producto p
        WHERE p.id_producto = $1 AND p.empresa_id = $2 AND p.estado_producto = 'activo'`,
      [productoId, empresaId],
    );
    if (!producto) throw new BadRequestException(`El producto #${productoId} no está disponible.`);

    const variantes = (producto.variantes || []).map((v: any) => ({
      ...v,
      id: Number(v.id),
      componentes: (v.componentes || []).map(Number),
    }));
    const { variante, nota } = resolverOpciones(
      { nombre: producto.nombre, atributos: mapearAtributos(producto.atributos), variantes },
      pedida.varianteId,
      pedida.componentes,
    );
    if (reservar && producto.maneja_inventario) {
      await reservarStock(em, empresaId, { id: productoId, nombre: producto.nombre }, cantidad, variante?.id ?? null);
    }

    const tasas = mapearImpuestos(producto.impuestos);
    const precio = precioBaseVariante(variante?.precio_final ?? null, Number(producto.precio_base || 0), tasas);
    const bruto = redondear(precio * cantidad);
    const descuento = redondear((bruto * porcentajeDescuento) / 100);
    const base = redondear(bruto - descuento);
    const impuestos = tasas.map((i) => ({
      ...i,
      base,
      valor: redondear((base * i.porcentaje) / 100 + i.valor_fijo * cantidad),
    }));
    const impuesto = redondear(impuestos.reduce((s, i) => s + i.valor, 0));
    return { productoId, cantidad, precio, bruto, descuento, impuesto, impuestos, nota };
  }

  private async resolverCliente(em: EntityManager, empresaId: number, clienteId?: number | null) {
    if (clienteId) {
      const [cliente] = await em.query(
        `SELECT id_tercero FROM public.tercero WHERE id_tercero = $1 AND empresa_id = $2 AND estado = 'activo'`,
        [Number(clienteId), empresaId],
      );
      if (!cliente) throw new BadRequestException('El cliente seleccionado no existe.');
      return Number(cliente.id_tercero);
    }

    // Candado por empresa: evita crear dos «Consumidor final» a la vez.
    await em.query(`SELECT pg_advisory_xact_lock(hashtext('consumidor_final'), $1::int)`, [empresaId]);
    const [existente] = await em.query(
      `SELECT id_tercero FROM public.tercero WHERE empresa_id = $1 AND numero_documento = $2 LIMIT 1`,
      [empresaId, DOCUMENTO_CONSUMIDOR_FINAL],
    );
    if (existente) return Number(existente.id_tercero);

    const [creado] = await em.query(
      `INSERT INTO public.tercero (empresa_id, tipo_persona, tipo_tercero, tipo_documento, numero_documento, nombre, estado)
       VALUES ($1, 'natural', 'cliente', 'CC', $2, 'Consumidor final', 'activo') RETURNING id_tercero`,
      [empresaId, DOCUMENTO_CONSUMIDOR_FINAL],
    );
    return Number(creado.id_tercero);
  }
}
