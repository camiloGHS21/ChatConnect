import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsuarioController } from './controllers/usuario.controller.js';
import { UsuarioModel } from './models/usuario.model.js';
import { UsuarioRepository } from './repositories/usuario.repository.js';

/** Controller ──► UsuarioRepository (TypeORM) ──► PostgreSQL */
@Module({
  imports: [TypeOrmModule.forFeature([UsuarioModel])],
  controllers: [UsuarioController],
  providers: [UsuarioRepository],
  exports: [UsuarioRepository],
})
export class UsuarioModule {}
