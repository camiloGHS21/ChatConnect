import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LicenciaController } from './controllers/licencia.controller.js';
import { PlataformaController } from './controllers/plataforma.controller.js';
import { LicenciaModel } from './models/licencia.model.js';
import { LicenciaServidorRepository } from './repositories/licencia-servidor.repository.js';
import { LicenciaRepository } from './repositories/licencia.repository.js';
import { PlataformaRepository } from './repositories/plataforma.repository.js';

/** Controller ──► Repository ──► PostgreSQL / servidor de licencias */
@Module({
  imports: [TypeOrmModule.forFeature([LicenciaModel])],
  controllers: [LicenciaController, PlataformaController],
  providers: [LicenciaRepository, LicenciaServidorRepository, PlataformaRepository],
  exports: [LicenciaRepository],
})
export class LicenciaModule {}
