import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Los atributos vuelven a ser de la empresa: ninguno queda amarrado a un solo producto. */
export class AtributosCompartidos1797283000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    // Sin producto_id, borrar un producto ya no arrastra atributos que otros pueden estar usando.
    await db.query('UPDATE public.atributo SET producto_id = NULL, borrador_id = NULL');
  }

  async down() {
    // No hay vuelta atrás: la relación con cada producto sigue en producto_atributo.
  }
}
