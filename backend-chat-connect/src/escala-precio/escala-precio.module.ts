import { Module } from '@nestjs/common';
import { EscalaPrecioController } from './controllers/escala-precio.controller.js';
import { EscalaPrecioRepository } from './repositories/escala-precio.repository.js';

/** Controller ──► EscalaPrecioRepository ──► PostgreSQL (public.precio) */
@Module({
  controllers: [EscalaPrecioController],
  providers: [EscalaPrecioRepository],
  exports: [EscalaPrecioRepository],
})
export class EscalaPrecioModule {}
