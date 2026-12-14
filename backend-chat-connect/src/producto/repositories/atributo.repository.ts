import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

/**
 * Editar y eliminar atributos y opciones de la empresa (compartidos por todos sus productos).
 * Se retiran con estado 'inactivo' para no perder el historial; nunca si aún hay unidades.
 */
@Injectable()
export class AtributoRepository {
  constructor(private readonly dataSource: DataSource) { }

  async editarAtributo(id: number, dto: { nombre?: string }, empresaId: number) {
    const nombre = (dto.nombre || '').trim();
    if (!nombre || nombre.length > 100) throw new BadRequestException('Escribe un nombre de hasta 100 caracteres.');
    return this.dataSource.transaction(async em => {
      await this.exigirAtributo(em, id, empresaId);
      const [repetido] = await em.query(
        `SELECT nombre FROM public.atributo
          WHERE empresa_id = $1 AND estado = 'activo' AND LOWER(nombre) = LOWER($2) AND id_atributo <> $3 LIMIT 1`,
        [empresaId, nombre, id],
      );
      if (repetido) throw new BadRequestException(`Ya existe el atributo «${repetido.nombre}».`);
      await em.query(
        `UPDATE public.atributo SET nombre = $3, updated_at = now() WHERE id_atributo = $1 AND empresa_id = $2`,
        [id, empresaId, nombre],
      );
      return { id, nombre };
    });
  }

  async eliminarAtributo(id: number, empresaId: number) {
    return this.dataSource.transaction(async em => {
      const nombre = await this.exigirAtributo(em, id, empresaId);
      const opciones: { id: string }[] = await em.query(
        `SELECT id_atributo_componente AS id FROM public.atributo_componente WHERE atributo_id = $1`, [id],
      );
      await this.retirarVariantes(em, opciones.map(o => Number(o.id)), `«${nombre}»`);
      await em.query(
        `DELETE FROM public.producto_atributo_componente WHERE producto_atributo_id IN
           (SELECT id_producto_atributo FROM public.producto_atributo WHERE atributo_id = $1)`, [id],
      );
      await em.query('DELETE FROM public.producto_atributo WHERE atributo_id = $1', [id]);
      // El código queda libre para que se pueda crear otro atributo con el mismo nombre.
      await em.query(
        `UPDATE public.atributo SET estado = 'inactivo', codigo = LEFT(codigo, 30) || '-X' || id_atributo,
           updated_at = now() WHERE id_atributo = $1 AND empresa_id = $2`, [id, empresaId],
      );
      return { id };
    });
  }

  async editarComponente(id: number, dto: { nombre?: string; valor?: string }, empresaId: number) {
    const nombre = (dto.nombre || '').trim();
    if (!nombre || nombre.length > 150) throw new BadRequestException('Escribe un nombre de hasta 150 caracteres.');
    const valor = (dto.valor || '').trim() || nombre;
    return this.dataSource.transaction(async em => {
      const actual = await this.exigirComponente(em, id, empresaId);
      const [repetido] = await em.query(
        `SELECT nombre FROM public.atributo_componente
          WHERE atributo_id = $1 AND estado = 'activo' AND LOWER(nombre) = LOWER($2)
            AND id_atributo_componente <> $3 LIMIT 1`,
        [actual.atributo_id, nombre, id],
      );
      if (repetido) throw new BadRequestException(`Ya existe la opción «${repetido.nombre}».`);
      await em.query(
        `UPDATE public.atributo_componente SET nombre = $2, valor = $3, updated_at = now()
          WHERE id_atributo_componente = $1`, [id, nombre, valor],
      );
      return { id, nombre, valor };
    });
  }

  async eliminarComponente(id: number, empresaId: number) {
    return this.dataSource.transaction(async em => {
      const actual = await this.exigirComponente(em, id, empresaId);
      await this.retirarVariantes(em, [id], `la opción «${actual.nombre}»`);
      await em.query('DELETE FROM public.producto_atributo_componente WHERE atributo_componente_id = $1', [id]);
      await em.query(
        `UPDATE public.atributo_componente SET estado = 'inactivo', codigo = LEFT(codigo, 30) || '-X' || id_atributo_componente,
           updated_at = now() WHERE id_atributo_componente = $1`, [id],
      );
      return { id };
    });
  }

  private async exigirAtributo(em: EntityManager, id: number, empresaId: number): Promise<string> {
    const [fila] = await em.query(
      `SELECT nombre FROM public.atributo WHERE id_atributo = $1 AND empresa_id = $2 AND estado = 'activo' FOR UPDATE`,
      [id, empresaId],
    );
    if (!fila) throw new NotFoundException('El atributo no existe.');
    return fila.nombre;
  }

  private async exigirComponente(em: EntityManager, id: number, empresaId: number) {
    const [fila] = await em.query(
      `SELECT atributo_id, nombre FROM public.atributo_componente
        WHERE id_atributo_componente = $1 AND empresa_id = $2 AND estado = 'activo' FOR UPDATE`,
      [id, empresaId],
    );
    if (!fila) throw new NotFoundException('La opción no existe.');
    return fila as { atributo_id: number; nombre: string };
  }

  /** Desactiva las variantes que usan esas opciones; se niega si alguna tiene existencias o reservas. */
  private async retirarVariantes(em: EntityManager, opciones: number[], que: string) {
    if (!opciones.length) return;
    const usadas = `SELECT vc.producto_variante_id FROM public.variante_componente vc
                     WHERE vc.atributo_componente_id = ANY($1)`;
    await em.query(
      `SELECT id_inventario FROM public.inventario WHERE producto_variante_id IN (${usadas}) FOR UPDATE`, [opciones],
    );
    const ocupados: { nombre: string; unidades: number }[] = await em.query(
      `SELECT p.nombre, SUM(GREATEST(i.existencia, i.reservado))::int AS unidades
         FROM public.inventario i
         JOIN public.producto p ON p.id_producto = i.producto_id
        WHERE i.producto_variante_id IN (${usadas}) AND (i.existencia > 0 OR i.reservado > 0)
        GROUP BY p.id_producto, p.nombre ORDER BY p.nombre LIMIT 3`, [opciones],
    );
    if (ocupados.length) {
      const lista = ocupados.map(o => `${o.nombre} (${o.unidades} uds)`).join(', ');
      throw new BadRequestException(
        `No se puede eliminar ${que}: todavía hay unidades en ${lista}. Puedes cambiarle el nombre, o dejar esas existencias en 0 desde Inventario y volver a eliminar.`,
      );
    }
    await em.query(
      `UPDATE public.producto_variante SET estado = 'inactivo', updated_at = now()
        WHERE id_producto_variante IN (${usadas})`, [opciones],
    );
  }
}
