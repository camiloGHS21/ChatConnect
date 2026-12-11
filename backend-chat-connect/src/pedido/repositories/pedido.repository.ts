import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PedidoEstadoModel, PedidoModel } from '../models/pedido.model.js';
import { liquidarReserva } from './pedido-inventario.helper.js';

/**
 * ============================================================================
 * REPOSITORIO DE PEDIDOS (Controller ──► Repository ──► PostgreSQL)
 * ============================================================================
 * Consultas operativas de pedidos y órdenes WhatsApp, más la transición de
 * estado (con trazabilidad en `pedido_estado`). No elimina pedidos.
 */
const ESTADOS_VALIDOS = ['pendiente', 'confirmado', 'en_preparacion', 'despachado', 'entregado', 'cancelado'];

@Injectable()
export class PedidoRepository {
  constructor(
    @InjectRepository(PedidoModel)
    private readonly pedidoRepo: Repository<PedidoModel>,
  ) {}

  /**
   * Lista todos los pedidos con sus terceros, ítems y productos asociados.
   */
  async listar(empresaId: number, filtros?: { estado?: string; search?: string }) {
    const qb = this.pedidoRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.tercero', 't')
      .leftJoinAndSelect('p.detalles', 'd')
      .leftJoinAndSelect('d.producto', 'prod')
      .where('p.empresaId = :empresaId', { empresaId })
      .orderBy('p.id', 'DESC');

    if (filtros?.estado && filtros.estado !== 'all') {
      qb.andWhere('LOWER(p.estado) = LOWER(:estado)', { estado: filtros.estado });
    }

    if (filtros?.search && filtros.search.trim()) {
      const term = `%${filtros.search.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(p.numeroPedido) LIKE :term OR LOWER(t.nombre) LIKE :term OR LOWER(t.apellido) LIKE :term OR LOWER(t.razonSocial) LIKE :term OR t.whatsapp LIKE :term)',
        { term },
      );
    }

    const pedidos = await qb.getMany();
    return pedidos.map((p) => this.mapearPedidoFrontend(p));
  }

  /**
   * Cuenta los pedidos de la empresa por cada estado del tablero (mismos estados que las pestañas
   * de la pantalla de pedidos).
   */
  async obtenerKpis(empresaId: number) {
    const res = await this.pedidoRepo
      .createQueryBuilder('p')
      .select("COUNT(CASE WHEN p.estado = 'pendiente' THEN 1 END)", 'pendientes')
      .addSelect("COUNT(CASE WHEN p.estado = 'en_preparacion' THEN 1 END)", 'preparacion')
      .addSelect("COUNT(CASE WHEN p.estado = 'despachado' THEN 1 END)", 'despachados')
      .addSelect("COUNT(CASE WHEN p.estado = 'entregado' THEN 1 END)", 'entregados')
      .where('p.empresaId = :empresaId', { empresaId })
      .getRawOne();

    return {
      totalPendientes: Number(res?.pendientes || 0),
      totalPreparacion: Number(res?.preparacion || 0),
      totalDespachados: Number(res?.despachados || 0),
      totalEntregados: Number(res?.entregados || 0),
    };
  }

  /**
   * Obtiene un pedido completo por su identificador.
   */
  async obtenerPorId(id: number, empresaId: number) {
    const pedido = await this.pedidoRepo
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.tercero', 't')
      .leftJoinAndSelect('p.detalles', 'd')
      .leftJoinAndSelect('d.producto', 'prod')
      .leftJoinAndSelect('p.estados', 'e')
      .where('p.id = :id AND p.empresaId = :empresaId', { id, empresaId })
      .orderBy('e.createdAt', 'ASC')
      .getOne();

    if (!pedido) {
      throw new NotFoundException(`Pedido #${id} no encontrado en la empresa ${empresaId}`);
    }

    return this.mapearPedidoFrontend(pedido);
  }

  /**
   * Actualiza el estado del pedido y registra el cambio en el historial,
   * ambos dentro de una misma transacción.
   */
  async actualizarEstado(id: number, empresaId: number, estado: string, comentario?: string) {
    const nuevo = (estado || '').trim().toLowerCase();
    if (!ESTADOS_VALIDOS.includes(nuevo)) {
      throw new BadRequestException(`Estado inválido: ${estado}`);
    }

    await this.pedidoRepo.manager.transaction(async (em) => {
      const pedido = await em.findOne(PedidoModel, { where: { id, empresaId } });
      if (!pedido) {
        throw new NotFoundException(`Pedido #${id} no encontrado en la empresa ${empresaId}`);
      }
      if (pedido.estado === nuevo) return;
      if (pedido.estado === 'borrador' && nuevo !== 'cancelado') {
        throw new BadRequestException('Un borrador no cambia de estado: edítalo y confírmalo desde el punto de venta.');
      }
      await liquidarReserva(em, empresaId, id, pedido.estado, nuevo);

      await em.update(PedidoModel, { id, empresaId }, { estado: nuevo });
      await em.insert(PedidoEstadoModel, {
        pedidoId: id,
        estado: nuevo,
        comentario: comentario || `Cambio a ${nuevo}`,
      });
    });

    return this.obtenerPorId(id, empresaId);
  }

  /**
   * Formatea la entidad Pedido para consumo homogéneo por el cliente web y WhatsApp.
   */
  private mapearPedidoFrontend(p: PedidoModel) {
    const t = p.tercero;
    const nombreCliente = t
      ? (t.razonSocial || `${t.nombre || ''} ${t.apellido || ''}`).trim() || 'Cliente WhatsApp'
      : 'Cliente Sin Registrar';

    const rawWhatsapp = t?.whatsapp?.replace(/\D/g, '') || '';
    const formattedWhatsapp = rawWhatsapp
      ? rawWhatsapp.startsWith('57')
        ? `+${rawWhatsapp.slice(0, 2)} ${rawWhatsapp.slice(2, 5)} ${rawWhatsapp.slice(5, 8)} ${rawWhatsapp.slice(8)}`
        : `+${rawWhatsapp}`
      : 'Sin WhatsApp';

    return {
      id: Number(p.id),
      numero_pedido: p.numeroPedido,
      cliente_id: Number(p.terceroId),
      cliente_nombre: nombreCliente,
      whatsapp: formattedWhatsapp,
      whatsapp_raw: rawWhatsapp,
      fecha: this.formatearFechaHumana(p.createdAt),
      created_at: p.createdAt,
      updated_at: p.updatedAt,
      tipo_entrega: p.tipoEntrega || 'domicilio',
      direccion_entrega: p.direccionEntrega || 'Retiro en Tienda',
      latitud: p.latitud ? Number(p.latitud) : null,
      longitud: p.longitud ? Number(p.longitud) : null,
      subtotal: Number(p.subtotal || 0),
      descuento: Number(p.descuento || 0),
      impuesto: Number(p.impuesto || 0),
      envio: Number(p.envio || 0),
      total: Number(p.total || 0),
      estado: p.estado || 'pendiente',
      nota: p.nota,
      items: (p.detalles || []).map((d) => ({
        id: Number(d.id),
        producto_id: Number(d.productoId),
        producto: d.producto?.nombre || `Producto #${d.productoId}`,
        codigo: d.producto?.codigoInterno || null,
        cantidad: Number(d.cantidad),
        unitario: Number(d.precioUnitario),
        precio_unitario: Number(d.precioUnitario),
        descuento: Number(d.descuento || 0),
        impuesto: Number(d.impuesto || 0),
        subtotal: Number(d.total),
        total: Number(d.total),
        nota: d.nota,
      })),
      historial_estados: (p.estados || []).map((e) => ({
        id: Number(e.id),
        estado: e.estado,
        comentario: e.comentario,
        created_at: e.createdAt,
      })),
    };
  }

  private formatearFechaHumana(fecha: Date | string): string {
    if (!fecha) return 'Reciente';
    const d = new Date(fecha);
    const ahora = new Date();
    const esHoy =
      d.getDate() === ahora.getDate() &&
      d.getMonth() === ahora.getMonth() &&
      d.getFullYear() === ahora.getFullYear();

    const tiempo = d.toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    if (esHoy) {
      return `Hoy ${tiempo}`;
    }

    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    const esAyer =
      d.getDate() === ayer.getDate() &&
      d.getMonth() === ayer.getMonth() &&
      d.getFullYear() === ayer.getFullYear();

    if (esAyer) {
      return `Ayer ${tiempo}`;
    }

    return `${d.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${tiempo}`;
  }
}
