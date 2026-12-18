import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { InventarioController } from './controllers/inventario.controller.js';
import { BodegaController } from './controllers/bodega.controller.js';
import { InventarioRepository } from './repositories/inventario.repository.js';
import { BodegaRepository } from './repositories/bodega.repository.js';

@Module({
  imports: [DatabaseModule],
  controllers: [BodegaController, InventarioController],
  providers: [InventarioRepository, BodegaRepository],
  exports: [InventarioRepository, BodegaRepository],
})
export class InventarioModule {}
