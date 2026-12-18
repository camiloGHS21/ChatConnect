import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  ParseIntPipe,
} from '@nestjs/common';
import { SoloAdmin } from '../../login/decorators/roles.decorator.js';
import { BodegaRepository } from '../repositories/bodega.repository.js';
import { CrearBodegaDto, ActualizarBodegaDto } from '../dto/bodega.dto.js';

@SoloAdmin()
@Controller('inventario')
export class BodegaController {
  constructor(private readonly bodegaRepo: BodegaRepository) {}

  /**
   * GET /inventario/bodegas
   * Lista las bodegas de la empresa (Principal siempre primera).
   */
  @Get('bodegas')
  async listarBodegas(
    @Query('empresa_id') empresaId?: string,
    @Query('solo_activas') soloActivas?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.bodegaRepo.listar(idEmpresa, soloActivas === 'true');
  }

  /**
   * POST /inventario/bodegas
   * Crea una nueva bodega para la empresa.
   */
  @Post('bodegas')
  async crearBodega(
    @Body() dto: CrearBodegaDto,
    @Query('empresa_id') empresaId?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.bodegaRepo.crear(idEmpresa, dto);
  }

  /**
   * PATCH /inventario/bodegas/:id
   * Actualiza nombre, código, descripción, estado o marca como principal una bodega.
   */
  @Patch('bodegas/:id')
  async actualizarBodega(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarBodegaDto,
    @Query('empresa_id') empresaId?: string,
  ) {
    const idEmpresa = empresaId ? parseInt(empresaId, 10) : 1;
    return this.bodegaRepo.actualizar(idEmpresa, id, dto);
  }
}
