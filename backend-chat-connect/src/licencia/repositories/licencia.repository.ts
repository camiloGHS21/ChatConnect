import { BadRequestException, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, Repository } from 'typeorm';
import { licenciaConfig } from '../licencia.config.js';
import { CREAR_TABLA_LICENCIA } from '../licencia.schema.js';
import { LicenciaModel } from '../models/licencia.model.js';
import { LicenciaServidorRepository } from './licencia-servidor.repository.js';

export interface EstadoLicencia {
  aplica: boolean;
  activa: boolean;
  venceEn: string | null;
  diasRestantes: number | null;
}

const CACHE_MS = 60_000;
const DIA_MS = 86_400_000;
const SIN_VENCIMIENTO_MS = 50 * 365 * DIA_MS;

@Injectable()
export class LicenciaRepository implements OnApplicationBootstrap {
  private readonly logger = new Logger(LicenciaRepository.name);
  private readonly cache = new Map<number, { vence: Date | null; leido: number }>();

  constructor(
    @InjectRepository(LicenciaModel) private readonly repo: Repository<LicenciaModel>,
    private readonly dataSource: DataSource,
    private readonly servidor: LicenciaServidorRepository,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!licenciaConfig().aplica) return;
    try {
      await this.asegurarTabla();
    } catch (error: any) {
      this.logger.error(`No se pudieron preparar las licencias: ${error?.message}`);
    }
  }

  async asegurarTabla(): Promise<void> {
    await this.dataSource.query(CREAR_TABLA_LICENCIA);
  }

  async estado(empresaId: number): Promise<EstadoLicencia> {
    if (!licenciaConfig().aplica) return { aplica: false, activa: true, venceEn: null, diasRestantes: null };
    const vence = await this.vencimiento(empresaId);
    if (!vence) return { aplica: true, activa: true, venceEn: null, diasRestantes: null };
    const resta = vence.getTime() - Date.now();
    return { aplica: true, activa: resta > 0, venceEn: vence.toISOString(), diasRestantes: Math.max(0, Math.ceil(resta / DIA_MS)) };
  }

  /** Gasta un código del panel y suma sus días a la licencia de la empresa. */
  async activar(empresaId: number, codigo: unknown, email: string, ip: string): Promise<EstadoLicencia> {
    if (!licenciaConfig().aplica) throw new BadRequestException({ error: 'Las licencias no están activadas en este servidor.' });
    const limpio = typeof codigo === 'string' ? codigo.trim().slice(0, 64) : '';
    if (!limpio) throw new BadRequestException({ error: 'Escribe el código de licencia.' });
    const canje = await this.servidor.canjear(limpio, email, ip);
    try {
      await this.sumar(empresaId, { dias: Number(canje.terms?.dias) || licenciaConfig().dias }, canje.codeId);
    } catch (error) {
      await this.servidor.liberar(canje.redemptionId);
      throw error;
    }
    return this.estado(empresaId);
  }

  /** Suma tiempo desde el vencimiento actual, o desde hoy si ya venció o no tenía. */
  async sumar(
    empresaId: number,
    tiempo: { dias?: number; meses?: number },
    codigoId: string | null = null,
    db: Pick<EntityManager, 'query'> = this.dataSource,
  ): Promise<string> {
    const [fila] = await db.query(
      `INSERT INTO public.licencia_empresa AS l (empresa_id, vence_en, codigo_id)
       VALUES ($1, now() + make_interval(months => $2, days => $3), $4)
       ON CONFLICT (empresa_id) DO UPDATE SET
         vence_en = CASE WHEN l.vence_en > now() + interval '50 years' THEN now() ELSE GREATEST(l.vence_en, now()) END
                    + make_interval(months => $2, days => $3),
         codigo_id = COALESCE($4, l.codigo_id),
         updated_at = now()
       RETURNING vence_en`,
      [empresaId, tiempo.meses ?? 0, tiempo.dias ?? 0, codigoId],
    );
    this.cache.delete(empresaId);
    return new Date(fila.vence_en).toISOString();
  }

  async bloquear(empresaId: number): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO public.licencia_empresa (empresa_id, vence_en) VALUES ($1, now())
       ON CONFLICT (empresa_id) DO UPDATE SET vence_en = now(), updated_at = now()`,
      [empresaId],
    );
    this.cache.delete(empresaId);
  }

  /** Fija la fecha tal cual (bloquear y desbloquear desde el panel). */
  async fijar(empresaId: number, venceEn: Date): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO public.licencia_empresa (empresa_id, vence_en) VALUES ($1, $2)
       ON CONFLICT (empresa_id) DO UPDATE SET vence_en = $2, updated_at = now()`,
      [empresaId, venceEn],
    );
    this.cache.delete(empresaId);
  }

  /** Sin registro, o a más de 50 años (pago único), la empresa no vence. */
  private async vencimiento(empresaId: number): Promise<Date | null> {
    const guardado = this.cache.get(empresaId);
    if (guardado && Date.now() - guardado.leido < CACHE_MS) return guardado.vence;
    const fila = await this.repo.findOne({ where: { empresa_id: empresaId } });
    const fecha = fila ? new Date(fila.vence_en) : null;
    const vence = fecha && fecha.getTime() - Date.now() < SIN_VENCIMIENTO_MS ? fecha : null;
    this.cache.set(empresaId, { vence, leido: Date.now() });
    return vence;
  }
}
