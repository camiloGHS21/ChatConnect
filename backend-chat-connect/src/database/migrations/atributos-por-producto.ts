import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Los registros antiguos conservan sus asociaciones, incluso si se usaban en varios productos. */
export class AtributosPorProducto1797282000000 implements MigrationInterface {
  async down(db: QueryRunner) {
    // Si dos productos ya usan el mismo nombre, PostgreSQL cancela la reversión sin perder datos.
    await db.query(`
      ALTER TABLE public.atributo ADD CONSTRAINT atributo_empresa_nombre_unique UNIQUE (empresa_id, nombre);
      DROP INDEX public.atributo_legacy_nombre;
      ALTER TABLE public.atributo DROP COLUMN producto_id, DROP COLUMN borrador_id;
    `);
  }

  async up(db: QueryRunner) {
    await db.query(`
      ALTER TABLE public.atributo
        ADD COLUMN IF NOT EXISTS producto_id bigint REFERENCES public.producto(id_producto) ON DELETE CASCADE,
        ADD COLUMN IF NOT EXISTS borrador_id uuid;
      UPDATE public.atributo a SET producto_id = unico.producto_id
        FROM (SELECT atributo_id, min(producto_id) AS producto_id
                FROM public.producto_atributo WHERE estado = 'activo'
               GROUP BY atributo_id HAVING count(*) = 1) unico
        JOIN public.producto p ON p.id_producto = unico.producto_id
       WHERE a.id_atributo = unico.atributo_id AND p.empresa_id = a.empresa_id
         AND a.producto_id IS NULL AND a.borrador_id IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS atributo_producto_nombre
        ON public.atributo (empresa_id, producto_id, nombre)
        WHERE producto_id IS NOT NULL AND estado = 'activo';
      CREATE UNIQUE INDEX IF NOT EXISTS atributo_borrador_nombre
        ON public.atributo (empresa_id, borrador_id, lower(nombre))
        WHERE borrador_id IS NOT NULL AND estado = 'activo';
      CREATE UNIQUE INDEX IF NOT EXISTS atributo_legacy_nombre
        ON public.atributo (empresa_id, nombre)
        WHERE producto_id IS NULL AND borrador_id IS NULL AND estado = 'activo';
      ALTER TABLE public.atributo DROP CONSTRAINT IF EXISTS atributo_empresa_nombre_unique;
    `);
  }
}
