import { Module } from '@nestjs/common';
import { ChatNotaController } from './controllers/chat-nota.controller.js';
import { ChatNotaRepository } from './repositories/chat-nota.repository.js';

/** Controller ──► ChatNotaRepository ──► PostgreSQL (public.mensaje) */
@Module({
  controllers: [ChatNotaController],
  providers: [ChatNotaRepository],
  exports: [ChatNotaRepository],
})
export class ChatNotaModule {}
