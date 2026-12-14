import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Public } from '../../login/decorators/public.decorator.js';
import { PlataformaGuard } from '../guards/plataforma.guard.js';
import { PlataformaRepository } from '../repositories/plataforma.repository.js';

/** API servidor a servidor para el panel de licencias (no usa sesión de usuario). */
@Public()
@UseGuards(PlataformaGuard)
@Controller('plataforma/empresas')
export class PlataformaController {
  constructor(private readonly plataforma: PlataformaRepository) {}

  @Get()
  listar() {
    return this.plataforma.listar();
  }

  @Get(':id')
  detalle(@Param('id') id: string) {
    return this.plataforma.detalle(id);
  }

  @Post()
  crear(@Body() dto: any) {
    return this.plataforma.crear(dto);
  }

  @Post(':id')
  editar(@Param('id') id: string, @Body() dto: any) {
    return this.plataforma.editar(id, dto);
  }

  @Post(':id/meses')
  renovar(@Param('id') id: string, @Body() dto: { meses?: number }) {
    return this.plataforma.renovar(id, dto?.meses);
  }

  @Post(':id/vence')
  vence(@Param('id') id: string, @Body() dto: { venceEn?: string }) {
    return this.plataforma.fijarVencimiento(id, dto?.venceEn);
  }

  @Post(':id/bloquear')
  bloquear(@Param('id') id: string) {
    return this.plataforma.bloquear(id);
  }
}
