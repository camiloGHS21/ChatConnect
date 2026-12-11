import {
  Controller,
  Body,
  Get,
  Patch,
  Post,
  Put,
  Param,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import { PedidoRepository } from '../repositories/pedido.repository.js';
import { PedidoCatalogoRepository } from '../repositories/pedido-catalogo.repository.js';
import { PedidoVentaRepository } from '../repositories/pedido-venta.repository.js';
import { PedidoEdicionRepository } from '../repositories/pedido-edicion.repository.js';
import { CrearPedidoDto } from '../dto/crear-pedido.dto.js';

/**
 * ============================================================================
 * CONTROLADOR DE PEDIDOS (Controller ──► Repository ──► PostgreSQL)
 * ============================================================================
 * Endpoints de consulta, creación de pedidos y actualización de estado.
 */
@Controller(['pedidos', 'pedido'])
export class PedidoController {
  constructor(
    private readonly pedidoRepo: PedidoRepository,
    private readonly ventaRepo: PedidoVentaRepository,
    private readonly catalogoRepo: PedidoCatalogoRepository,
    private readonly edicionRepo: PedidoEdicionRepository,
  ) {}

  /**
   * GET /pedido/catalogo
   * Productos activos con imagen, precio, disponibilidad, atributos y variantes.
   */
  @Get('catalogo')
  async catalogo(@Query('empresa_id') empresaId?: string) {
    return this.catalogoRepo.productos(empresaId ? parseInt(empresaId, 10) : 1);
  }

  /**
   * GET /pedido/categorias
   * Categorías y subcategorías activas de la empresa.
   */
  @Get('categorias')
  async categorias(@Query('empresa_id') empresaId?: string) {
    return this.catalogoRepo.categorias(empresaId ? parseInt(empresaId, 10) : 1);
  }

  /**
   * POST /pedido
   * Crea un pedido desde el CRM y reserva su inventario.
   */
  @Post()
  async crear(@Body() dto: CrearPedidoDto, @Query('empresa_id') empresaId?: string) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    const id = await this.ventaRepo.crear(dto, idEmpresa);
    return this.pedidoRepo.obtenerPorId(id, idEmpresa);
  }

  /**
   * PUT /pedido/:id
   * Reemplaza el contenido de un borrador o pedido confirmado (reserva el inventario de nuevo si aplica).
   */
  @Put(':id')
  async actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CrearPedidoDto,
    @Query('empresa_id') empresaId?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    await this.ventaRepo.actualizar(id, dto, idEmpresa);
    return this.pedidoRepo.obtenerPorId(id, idEmpresa);
  }

  /**
   * GET /pedido/:id/edicion
   * Pedido editable con la forma del punto de venta (variante y opciones de cada línea).
   */
  @Get(':id/edicion')
  async edicion(@Param('id', ParseIntPipe) id: number, @Query('empresa_id') empresaId?: string) {
    return this.edicionRepo.obtener(id, empresaId ? parseInt(empresaId, 10) : 1);
  }

  /**
   * GET /pedidos | GET /pedido
   * Lista pedidos formalizados con filtros opcionales de estado o búsqueda.
   */
  @Get()
  async listar(
    @Query('empresa_id') empresaId?: string,
    @Query('estado') estado?: string,
    @Query('search') search?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.pedidoRepo.listar(idEmpresa, { estado, search });
  }

  /**
   * GET /pedidos/kpis | GET /pedido/kpis
   * Retorna métricas en tiempo real para las tarjetas KPI de la vista de pedidos.
   */
  @Get('kpis')
  async obtenerKpis(@Query('empresa_id') empresaId?: string) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.pedidoRepo.obtenerKpis(idEmpresa);
  }

  /**
   * GET /pedidos/:id | GET /pedido/:id
   * Obtiene el detalle completo de un pedido con sus ítems cotizados.
   */
  @Get(':id')
  async obtenerPorId(
    @Param('id', ParseIntPipe) id: number,
    @Query('empresa_id') empresaId?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.pedidoRepo.obtenerPorId(id, idEmpresa);
  }

  /**
   * PATCH /pedido/:id/estado
   * Cambia el estado del pedido y lo persiste en PostgreSQL con historial.
   */
  @Patch(':id/estado')
  async actualizarEstado(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { estado: string; comentario?: string },
    @Query('empresa_id') empresaId?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.pedidoRepo.actualizarEstado(id, idEmpresa, body?.estado, body?.comentario);
  }
}
