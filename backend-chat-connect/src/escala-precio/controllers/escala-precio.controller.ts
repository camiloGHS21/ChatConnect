import { Body, Controller, Get, Param, ParseIntPipe, Put, Query, UnauthorizedException } from '@nestjs/common';
import { SoloAdmin } from '../../login/decorators/roles.decorator.js';
import { ReemplazarEscalasDto } from '../dto/escala-precio.dto.js';
import { EscalaPrecioRepository } from '../repositories/escala-precio.repository.js';

/** Escalas de precio por cantidad (RF-06). Solo administradores; la empresa sale siempre del JWT. */
@SoloAdmin()
@Controller('escalas-precio')
export class EscalaPrecioController {
  constructor(private readonly escalaRepo: EscalaPrecioRepository) {}

  @Get('producto/:id')
  listar(@Param('id', ParseIntPipe) id: number, @Query('empresa_id') empresaId?: string) {
    return this.escalaRepo.listar(this.empresa(empresaId), id);
  }

  @Put('producto/:id')
  reemplazar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReemplazarEscalasDto,
    @Query('empresa_id') empresaId?: string,
  ) {
    return this.escalaRepo.reemplazar(this.empresa(empresaId), id, dto?.escalas);
  }

  /** Precio unitario aplicable: /escalas-precio/producto/5/calcular?cantidad=20&lista_precio_id=2 */
  @Get('producto/:id/calcular')
  calcular(
    @Param('id', ParseIntPipe) id: number,
    @Query('cantidad') cantidad?: string,
    @Query('lista_precio_id') listaPrecioId?: string,
    @Query('empresa_id') empresaId?: string,
  ) {
    return this.escalaRepo.calcular(this.empresa(empresaId), id, { cantidad, listaPrecioId });
  }

  private empresa(valor?: string): number {
    const id = Number(valor);
    if (!Number.isInteger(id) || id <= 0) {
      throw new UnauthorizedException({ error: 'La sesión no tiene una empresa válida', code: 'AUTH_REQUIRED' });
    }
    return id;
  }
}
