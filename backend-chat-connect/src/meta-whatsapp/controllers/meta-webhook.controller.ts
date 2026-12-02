import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../login/decorators/public.decorator.js';
import { MetaWebhookRepository } from '../repositories/meta-webhook.repository.js';

/**
 * Webhook de WhatsApp para Meta: URL de devolución de llamada = `<API>/meta-whatsapp/webhook`.
 *
 * Es público (Meta no envía JWT) y sin límite por IP (el tráfico lo origina Meta), pero cada
 * petición se autentica: el GET con el token de verificación y el POST con la firma del cuerpo.
 */
@Public()
@SkipThrottle()
@Controller('meta-whatsapp/webhook')
export class MetaWebhookController {
  constructor(private readonly webhookRepo: MetaWebhookRepository) {}

  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  verificar(
    @Query('hub.mode') modo?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') desafio?: string,
  ) {
    return this.webhookRepo.verificarSuscripcion(modo, token, desafio);
  }

  @Post()
  @HttpCode(200)
  async recibir(
    @Req() req: RawBodyRequest<object>,
    @Headers('x-hub-signature-256') firma: string | undefined,
    @Body() cuerpo: unknown,
  ) {
    if (!this.webhookRepo.firmaValida(req.rawBody, firma)) {
      throw new ForbiddenException('Firma del webhook inválida');
    }
    const { procesados } = await this.webhookRepo.procesar(cuerpo);
    return { received: true, procesados };
  }
}
