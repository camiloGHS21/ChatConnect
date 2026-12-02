import { Body, Controller, Get, HttpCode, Post, Query, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  EmbeddedSignupDto,
  RegisterNumberDto,
  RequestVerificationCodeDto,
  SendTestMessageDto,
  VerifyCodeDto,
} from '../dto/meta-whatsapp.dto.js';
import { MetaWhatsappRepository } from '../repositories/meta-whatsapp.repository.js';
import { SoloAdmin } from '../../login/decorators/roles.decorator.js';

/** Los pasos que disparan SMS/llamadas o mensajes reales se limitan a 5 por minuto. */
const LIMITE_ESTRICTO = { default: { limit: 5, ttl: 60_000 } };

/**
 * Flujo de verificación de WhatsApp en Meta Cloud API.
 * La empresa llega siempre del JWT (el JwtAuthGuard global fuerza ?empresa_id).
 */
@SoloAdmin()
@Controller('meta-whatsapp')
export class MetaWhatsappController {
  constructor(private readonly metaRepo: MetaWhatsappRepository) {}

  /** app_id y config_id para lanzar Embedded Signup en el frontend. Sin secretos. */
  @Get('config')
  config() {
    return this.metaRepo.obtenerConfigPublica();
  }

  @Get('estado')
  estado(@Query('empresa_id') empresaId?: string) {
    return this.metaRepo.obtenerEstado(this.empresa(empresaId));
  }

  @Get('diagnostico')
  diagnostico(@Query('empresa_id') empresaId?: string) {
    return this.metaRepo.diagnosticar(this.empresa(empresaId));
  }

  @Post('vincular')
  @HttpCode(200)
  vincular(@Body() dto: EmbeddedSignupDto, @Query('empresa_id') empresaId?: string) {
    return this.metaRepo.vincular(this.empresa(empresaId), dto ?? {});
  }

  @Post('solicitar-codigo')
  @HttpCode(200)
  @Throttle(LIMITE_ESTRICTO)
  solicitarCodigo(@Body() dto: RequestVerificationCodeDto, @Query('empresa_id') empresaId?: string) {
    return this.metaRepo.solicitarCodigo(this.empresa(empresaId), dto ?? ({} as RequestVerificationCodeDto));
  }

  @Post('verificar-codigo')
  @HttpCode(200)
  @Throttle(LIMITE_ESTRICTO)
  verificarCodigo(@Body() dto: VerifyCodeDto, @Query('empresa_id') empresaId?: string) {
    return this.metaRepo.verificarCodigo(this.empresa(empresaId), dto ?? ({} as VerifyCodeDto));
  }

  @Post('registrar')
  @HttpCode(200)
  @Throttle(LIMITE_ESTRICTO)
  registrar(@Body() dto: RegisterNumberDto, @Query('empresa_id') empresaId?: string) {
    return this.metaRepo.registrar(this.empresa(empresaId), dto ?? ({} as RegisterNumberDto));
  }

  @Post('suscribir-webhooks')
  @HttpCode(200)
  suscribirWebhooks(@Query('empresa_id') empresaId?: string) {
    return this.metaRepo.suscribirWebhooks(this.empresa(empresaId));
  }

  @Post('mensaje-prueba')
  @HttpCode(200)
  @Throttle(LIMITE_ESTRICTO)
  mensajePrueba(@Body() dto: SendTestMessageDto, @Query('empresa_id') empresaId?: string) {
    return this.metaRepo.enviarPrueba(this.empresa(empresaId), dto ?? ({} as SendTestMessageDto));
  }

  /** Sin empresa no hay tenant: nunca se asume una por defecto en este módulo. */
  private empresa(valor?: string): number {
    const id = Number(valor);
    if (!Number.isInteger(id) || id <= 0) {
      throw new UnauthorizedException({ error: 'La sesión no tiene una empresa válida', code: 'AUTH_REQUIRED' });
    }
    return id;
  }
}
