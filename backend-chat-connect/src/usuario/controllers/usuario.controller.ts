import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { SoloAdmin } from '../../login/decorators/roles.decorator.js';
import { ActualizarUsuarioDto, CrearUsuarioDto } from '../dto/usuario.dto.js';
import { UsuarioRepository } from '../repositories/usuario.repository.js';

/** Usuarios de la empresa. Solo administradores; la empresa sale siempre del JWT. */
@SoloAdmin()
@Controller('usuarios')
export class UsuarioController {
  constructor(private readonly usuarioRepo: UsuarioRepository) {}

  @Get()
  listar(@Query('empresa_id') empresaId?: string) {
    return this.usuarioRepo.listar(this.empresa(empresaId));
  }

  @Post()
  @HttpCode(201)
  crear(@Body() dto: CrearUsuarioDto, @Query('empresa_id') empresaId?: string) {
    return this.usuarioRepo.crear(this.empresa(empresaId), dto ?? ({} as CrearUsuarioDto));
  }

  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarUsuarioDto,
    @Req() req: { user?: { sub?: number } },
    @Query('empresa_id') empresaId?: string,
  ) {
    return this.usuarioRepo.actualizar(this.empresa(empresaId), id, dto ?? {}, req.user?.sub);
  }

  private empresa(valor?: string): number {
    const id = Number(valor);
    if (!Number.isInteger(id) || id <= 0) {
      throw new UnauthorizedException({ error: 'La sesión no tiene una empresa válida', code: 'AUTH_REQUIRED' });
    }
    return id;
  }
}
