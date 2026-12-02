import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CanalModel } from '../models/meta-whatsapp.model.js';

export interface DatosCanal {
  phoneNumber?: string | null;
  phoneNumberId?: string;
  wabaId?: string | null;
  businessAccountId?: string | null;
  appId?: string | null;
  estado?: string;
  /** Se fusiona sobre `configuracion` (JSONB); no la reemplaza. */
  config?: Record<string, unknown>;
}

/** Persistencia del canal de WhatsApp (`public.canal`) por empresa. */
@Injectable()
export class MetaCanalRepository {
  constructor(
    @InjectRepository(CanalModel)
    private readonly canalRepo: Repository<CanalModel>,
  ) {}

  /** Canal de WhatsApp (Meta) de la empresa; el más antiguo si hubiera varios. */
  obtener(empresaId: number): Promise<CanalModel | null> {
    return this.canalRepo.findOne({
      where: { empresaId, tipo: 'whatsapp', proveedor: 'meta' },
      order: { id: 'ASC' },
    });
  }

  /** Canal por Phone Number ID (lo usa el webhook, que no trae sesión de empresa). */
  obtenerPorPhoneNumberId(phoneNumberId: string): Promise<CanalModel | null> {
    return this.canalRepo.findOne({ where: { phoneNumberId } });
  }

  /** Crea o actualiza el canal de la empresa. Para crearlo se exige `phoneNumberId`. */
  async guardar(empresaId: number, datos: DatosCanal): Promise<CanalModel> {
    const existente = await this.obtener(empresaId);
    const phoneNumberId = datos.phoneNumberId ?? existente?.phoneNumberId;
    if (!phoneNumberId) {
      throw new BadRequestException('Falta el Phone Number ID para crear el canal de WhatsApp');
    }

    // phone_number_id es único en toda la plataforma: no se puede tomar el de otra empresa.
    const duenio = await this.canalRepo.findOne({ where: { phoneNumberId } });
    if (duenio && Number(duenio.empresaId) !== empresaId) {
      throw new ConflictException('Ese número de WhatsApp ya está vinculado a otra empresa');
    }

    const canal =
      existente ??
      this.canalRepo.create({ empresaId, tipo: 'whatsapp', proveedor: 'meta', estado: 'pendiente' });
    canal.phoneNumberId = phoneNumberId;
    if (datos.phoneNumber !== undefined) canal.phoneNumber = datos.phoneNumber ?? undefined;
    if (datos.wabaId !== undefined) canal.wabaId = datos.wabaId ?? undefined;
    if (datos.businessAccountId !== undefined) canal.businessAccountId = datos.businessAccountId ?? undefined;
    if (datos.appId !== undefined) canal.appId = datos.appId ?? undefined;
    if (datos.estado) canal.estado = datos.estado;
    if (datos.config) canal.configuracion = { ...(canal.configuracion ?? {}), ...datos.config };
    return this.canalRepo.save(canal);
  }

  /** Atajo para anotar el avance de un paso del flujo sin tocar los demás datos. */
  async anotar(canal: CanalModel, config: Record<string, unknown>, estado?: string): Promise<CanalModel> {
    canal.configuracion = { ...(canal.configuracion ?? {}), ...config };
    if (estado) canal.estado = estado;
    return this.canalRepo.save(canal);
  }
}
