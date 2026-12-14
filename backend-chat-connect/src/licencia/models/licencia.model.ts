import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('licencia_empresa', { schema: 'public' })
export class LicenciaModel {
  @PrimaryColumn({ type: 'bigint', name: 'empresa_id' })
  empresa_id: number;

  @Column({ type: 'timestamptz' })
  vence_en: Date;

  @Column({ type: 'varchar', length: 40, nullable: true })
  codigo_id: string | null;

  @Column({ type: 'timestamptz' })
  updated_at: Date;
}
