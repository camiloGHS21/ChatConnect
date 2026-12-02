import { Body, Controller, HttpCode, Param, ParseIntPipe, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { CrearNotaChatDto } from '../dto/nota-chat.dto.js';
import { ChatNotaRepository } from '../repositories/chat-nota.repository.js';

/** Notas internas del chat. Admin y Asesor pueden escribirlas; la empresa sale del JWT. */
@Controller('chat-notas')
export class ChatNotaController {
  constructor(private readonly notaRepo: ChatNotaRepository) {}

  @Post('conversaciones/:id')
  @HttpCode(200)
  crear(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CrearNotaChatDto,
    @Req() req: { user?: { sub?: number } },
    @Query('empresa_id') empresaId?: string,
  ) {
    const empresa = Number(empresaId);
    if (!Number.isInteger(empresa) || empresa <= 0) {
      throw new UnauthorizedException({ error: 'La sesión no tiene una empresa válida', code: 'AUTH_REQUIRED' });
    }
    return this.notaRepo.crear(empresa, id, dto?.texto, req.user?.sub);
  }
}
