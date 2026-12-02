import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetaWebhookController } from './controllers/meta-webhook.controller.js';
import { MetaWhatsappController } from './controllers/meta-whatsapp.controller.js';
import { CanalModel } from './models/meta-whatsapp.model.js';
import { MetaCanalRepository } from './repositories/meta-canal.repository.js';
import { MetaDiagnosticoRepository } from './repositories/meta-diagnostico.repository.js';
import { MetaWebhookRepository } from './repositories/meta-webhook.repository.js';
import { MetaWhatsappRepository } from './repositories/meta-whatsapp.repository.js';

/** Controller ──► MetaWhatsappRepository (fachada) ──► MetaCanalRepository ──► PostgreSQL */
@Module({
  imports: [TypeOrmModule.forFeature([CanalModel])],
  controllers: [MetaWhatsappController, MetaWebhookController],
  providers: [MetaWhatsappRepository, MetaCanalRepository, MetaDiagnosticoRepository, MetaWebhookRepository],
  exports: [MetaWhatsappRepository],
})
export class MetaWhatsappModule {}
