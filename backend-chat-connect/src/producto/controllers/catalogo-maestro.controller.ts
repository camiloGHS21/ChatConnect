import { Body, Controller, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { SoloAdmin } from '../../login/decorators/roles.decorator.js';
import { CatalogoMaestroRepository } from '../repositories/catalogo-maestro.repository.js';

const empresa = (empresaId?: string) => (empresaId ? parseInt(empresaId, 10) : 1);

/** Creación de tipos de inventario y unidades de medida, y carga de datos predefinidos. */
@SoloAdmin()
@Controller('productos')
export class CatalogoMaestroController {
  constructor(private readonly catalogoMaestroRepo: CatalogoMaestroRepository) {}

  @Post('tipos-inventario')
  @HttpCode(HttpStatus.CREATED)
  crearTipoInventario(@Body() dto: { nombre?: string; descripcion?: string }, @Query('empresa_id') empresaId?: string) {
    return this.catalogoMaestroRepo.crearTipoInventario(dto, empresa(empresaId));
  }

  @Post('medidas')
  @HttpCode(HttpStatus.CREATED)
  crearMedida(@Body() dto: { nombre?: string; codigo?: string }, @Query('empresa_id') empresaId?: string) {
    return this.catalogoMaestroRepo.crearMedida(dto, empresa(empresaId));
  }

  @Post('catalogos/predefinidos')
  @HttpCode(HttpStatus.OK)
  cargarPredefinidos(@Query('empresa_id') empresaId?: string) {
    return this.catalogoMaestroRepo.cargarPredefinidos(empresa(empresaId));
  }
}
