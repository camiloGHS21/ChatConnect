import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoginController } from './controllers/login.controller.js';
import { LoginRepository } from './repositories/login.repository.js';
import { DatabaseModule } from '../database/database.module.js';
import { EmpresaModel, UsuarioModel } from './models/login.model.js';

import { CsrfGuard } from './guards/csrf.guard.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { LicenciaGuard } from '../licencia/guards/licencia.guard.js';
import { LicenciaModule } from '../licencia/licencia.module.js';

/**
 * ============================================================================
 * MÓDULO DE LOGIN (Controller ──► Repository)
 * ============================================================================
 * Estructura simplificada sin capas intermedias:
 * - LoginController: Expone endpoints y gestiona el flujo de login.
 * - LoginRepository: Maneja consultas TypeORM a PostgreSQL.
 */
@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 30,
      },
    ]),
    DatabaseModule,
    TypeOrmModule.forFeature([EmpresaModel, UsuarioModel]),
    LicenciaModule,
  ],
  controllers: [LoginController],
  providers: [
    LoginRepository,
    CsrfGuard,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // Autenticación JWT y empresa forzada desde el token en toda la API,
    // salvo las rutas marcadas con @Public() (login y token CSRF).
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // Roles Admin/Asesor (RNF-05): se evalúa después del JWT, que deja request.user.
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    // Licencia vencida: se comprueba con la empresa que viene en el JWT.
    {
      provide: APP_GUARD,
      useClass: LicenciaGuard,
    },
  ],
  exports: [LoginRepository, CsrfGuard],
})
export class LoginModule {}
