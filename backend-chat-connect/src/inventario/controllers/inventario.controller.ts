import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  ParseIntPipe,
} from '@nestjs/common';
import { SoloAdmin } from '../../login/decorators/roles.decorator.js';
import { InventarioRepository } from '../repositories/inventario.repository.js';
import { AjustarStockDto } from '../dto/ajustar-stock.dto.js';

@SoloAdmin()
@Controller('inventario')
export class InventarioController {
  constructor(private readonly inventarioRepo: InventarioRepository) {}

  /**
   * GET /inventario
   * Lista todos los productos y su disponibilidad en inventario.
   */
  @Get()
  async listar(
    @Query('empresa_id') empresaId?: string,
    @Query('search') search?: string,
    @Query('filter') filterLevel?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.inventarioRepo.listar(idEmpresa, { search, filterLevel });
  }

  /**
   * GET /inventario/kpis
   * Retorna métricas globales de existencias, reservas y artículos críticos.
   */
  @Get('kpis')
  async obtenerKpis(@Query('empresa_id') empresaId?: string) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.inventarioRepo.obtenerKpis(idEmpresa);
  }

  /**
   * GET /inventario/:productoId/atributos
   * Atributos y variantes que se pueden elegir al agregar existencias.
   */
  @Get(':productoId/atributos')
  async atributos(@Param('productoId', ParseIntPipe) productoId: number, @Query('empresa_id') empresaId?: string) {
    return this.inventarioRepo.opcionesDeExistencia(productoId, empresaId ? parseInt(empresaId, 10) : 1);
  }

  /**
   * POST /inventario/:productoId/ajuste
   * Ajusta la existencia física de un producto (o de una de sus variantes): con `incremento` suma
   * unidades a lo que haya; con `existencia` fija el valor final.
   */
  @Post(':productoId/ajuste')
  async ajustarStock(
    @Param('productoId', ParseIntPipe) productoId: number,
    @Body() dto: AjustarStockDto,
    @Query('empresa_id') empresaId?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    const varianteId = dto.variante_id === undefined || dto.variante_id === null ? undefined : Number(dto.variante_id);
    if (dto.incremento !== undefined && dto.incremento !== null) {
      const componentes = Array.isArray(dto.componentes) && dto.componentes.length ? dto.componentes : undefined;
      const opciones: [number[]?] = componentes ? [componentes] : [];
      return this.inventarioRepo.ajustarStock(productoId, Number(dto.incremento), idEmpresa, varianteId, true, ...opciones);
    }
    return this.inventarioRepo.ajustarStock(productoId, Number(dto.existencia), idEmpresa, varianteId);
  }
}
