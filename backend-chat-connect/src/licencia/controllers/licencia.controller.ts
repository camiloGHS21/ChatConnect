import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { SoloAdmin } from '../../login/decorators/roles.decorator.js';
import { SinLicencia } from '../decorators/sin-licencia.decorator.js';
import { LicenciaRepository } from '../repositories/licencia.repository.js';

@SinLicencia()
@Controller('licencia')
export class LicenciaController {
  constructor(private readonly licencias: LicenciaRepository) {}

  @Get()
  estado(@Req() req: any) {
    return this.licencias.estado(req.user.empresa_id);
  }

  @SoloAdmin()
  @Post('activar')
  activar(@Req() req: any, @Body() dto: { codigo?: string }) {
    return this.licencias.activar(req.user.empresa_id, dto?.codigo, req.user.email, req.ip);
  }
}
