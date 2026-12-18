import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Crea la tabla de bodegas, garantiza que cada empresa tenga su bodega "Principal"
 * por defecto y la asigna a las filas existentes de inventario sin bodega.
 */
export class Bodegas1797284000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      CREATE TABLE IF NOT EXISTS public.bodega (
        id_bodega BIGSERIAL PRIMARY KEY,
        empresa_id BIGINT NOT NULL,
        codigo VARCHAR(30) NOT NULL DEFAULT 'PRINCIPAL',
        nombre VARCHAR(120) NOT NULL,
        descripcion VARCHAR(255),
        es_principal BOOLEAN NOT NULL DEFAULT FALSE,
        estado VARCHAR(20) NOT NULL DEFAULT 'activo',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT bodega_estado_check CHECK (estado IN ('activo', 'inactivo')),
        CONSTRAINT bodega_empresa_fk
          FOREIGN KEY (empresa_id)
          REFERENCES public.empresa(id_empresa)
          ON UPDATE CASCADE ON DELETE CASCADE
      );
    `);

    await db.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_bodega_empresa_nombre
      ON public.bodega (empresa_id, lower(nombre));
    `);

    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_bodega_empresa_principal
      ON public.bodega (empresa_id, es_principal DESC, id_bodega ASC);
    `);

    // Garantiza una bodega "Principal" por cada empresa que aún no tenga una.
    await db.query(`
      INSERT INTO public.bodega (empresa_id, codigo, nombre, descripcion, es_principal, estado)
      SELECT e.id_empresa, 'PRINCIPAL', 'Principal', 'Bodega principal por defecto', TRUE, 'activo'
      FROM public.empresa e
      WHERE NOT EXISTS (
        SELECT 1 FROM public.bodega b
        WHERE b.empresa_id = e.id_empresa AND b.es_principal = TRUE
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.bodega b
        WHERE b.empresa_id = e.id_empresa AND lower(b.nombre) = 'principal'
      );
    `);

    // Asigna la bodega principal a las filas existentes de inventario sin bodega.
    await db.query(`
      UPDATE public.inventario i
      SET bodega_id = b.id_bodega
      FROM public.bodega b
      WHERE i.empresa_id = b.empresa_id
        AND b.es_principal = TRUE
        AND i.bodega_id IS NULL;
    `);
  }

  async down() {
    // No se eliminan bodegas existentes en rollback automático.
  }
}
