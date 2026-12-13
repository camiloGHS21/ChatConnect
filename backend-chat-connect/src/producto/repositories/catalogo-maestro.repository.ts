import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { ATRIBUTOS_PREDEFINIDOS, MEDIDAS_PREDEFINIDAS, TIPOS_PREDEFINIDOS } from './catalogo-predefinido.data.js';

type Consulta = Pick<EntityManager, 'query'>;

/**
 * Inserta sin chocar con filas creadas antes con un id explícito: la secuencia se adelanta en la
 * misma sentencia. No inserta nada si ya existe uno con el mismo código o nombre en la empresa.
 */
const SQL_MEDIDA = `
  INSERT INTO public.medida (id_medida, empresa_id, codigo, nombre, estado)
  SELECT setval(pg_get_serial_sequence('public.medida', 'id_medida'), (SELECT COALESCE(MAX(id_medida), 0) FROM public.medida) + 1),
         $1, $2::varchar, $3::varchar, 'activo'
   WHERE NOT EXISTS (SELECT 1 FROM public.medida
                      WHERE empresa_id = $1 AND (UPPER(codigo) = UPPER($2::varchar) OR LOWER(nombre) = LOWER($3::varchar)))
  RETURNING id_medida AS id, codigo, nombre`;

const SQL_TIPO = `
  INSERT INTO public.tipo_inventario (id_tipo_inventario, empresa_id, nombre, descripcion, estado)
  SELECT setval(pg_get_serial_sequence('public.tipo_inventario', 'id_tipo_inventario'),
                (SELECT COALESCE(MAX(id_tipo_inventario), 0) FROM public.tipo_inventario) + 1),
         $1, $2::varchar, $3::text, 'activo'
   WHERE NOT EXISTS (SELECT 1 FROM public.tipo_inventario WHERE empresa_id = $1 AND LOWER(nombre) = LOWER($2::varchar))
  RETURNING id_tipo_inventario AS id, nombre, descripcion`;

/**
 * ============================================================================
 * REPOSITORIO DE CATÁLOGOS MAESTROS (Controller ──► Repository ──► PostgreSQL)
 * ============================================================================
 * Crea tipos de inventario y unidades de medida, y carga los datos predefinidos.
 */
@Injectable()
export class CatalogoMaestroRepository {
  constructor(private readonly dataSource: DataSource) {}

  async crearTipoInventario(dto: { nombre?: string; descripcion?: string }, empresaId: number) {
    const nombre = (dto?.nombre || '').trim();
    if (!nombre) throw new BadRequestException('Escribe el nombre del tipo de inventario.');
    const [creado] = await this.dataSource.query(SQL_TIPO, [empresaId, nombre, (dto.descripcion || '').trim() || null]);
    if (!creado) throw new BadRequestException(`Ya existe el tipo de inventario "${nombre}".`);
    return { id: Number(creado.id), nombre: creado.nombre, descripcion: creado.descripcion };
  }

  async crearMedida(dto: { nombre?: string; codigo?: string }, empresaId: number) {
    const nombre = (dto?.nombre || '').trim();
    if (!nombre) throw new BadRequestException('Escribe el nombre de la unidad de medida.');
    const codigo = ((dto.codigo || '').trim() || nombre.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'UM').toUpperCase();
    const [creada] = await this.dataSource.query(SQL_MEDIDA, [empresaId, codigo, nombre]);
    if (!creada) throw new BadRequestException(`Ya existe una unidad de medida con ese nombre o el código ${codigo}.`);
    return { id: Number(creada.id), codigo: creada.codigo, nombre: creada.nombre };
  }

  /** Agrega lo que falte de la lista predefinida; lo que la empresa ya tiene no se toca. */
  async cargarPredefinidos(empresaId: number) {
    return this.dataSource.transaction(async (em) => {
      const creados = { tiposInventario: 0, medidas: 0, atributos: 0, opciones: 0 };
      for (const t of TIPOS_PREDEFINIDOS) {
        const filas = await em.query(SQL_TIPO, [empresaId, t.nombre, t.descripcion]);
        creados.tiposInventario += filas.length;
      }
      for (const m of MEDIDAS_PREDEFINIDAS) {
        const filas = await em.query(SQL_MEDIDA, [empresaId, m.codigo, m.nombre]);
        creados.medidas += filas.length;
      }
      for (const atributo of ATRIBUTOS_PREDEFINIDOS) {
        const { id, nuevo } = await this.asegurarAtributo(em, empresaId, atributo.nombre, atributo.codigo);
        if (nuevo) creados.atributos += 1;
        for (const [indice, [nombre, codigo]] of atributo.opciones.entries()) {
          const filas = await em.query(
            `INSERT INTO public.atributo_componente (empresa_id, atributo_id, nombre, codigo, valor, orden, estado)
             SELECT $1, $2, $3::varchar, $4::varchar, $3::varchar, $5, 'activo'
              WHERE NOT EXISTS (SELECT 1 FROM public.atributo_componente
                                 WHERE atributo_id = $2 AND (LOWER(nombre) = LOWER($3::varchar) OR UPPER(codigo) = UPPER($4::varchar)))
             RETURNING id_atributo_componente`,
            [empresaId, id, nombre, codigo, indice + 1],
          );
          creados.opciones += filas.length;
        }
      }
      return creados;
    });
  }

  /** Reutiliza el atributo de la empresa aunque difiera en mayúsculas (p. ej. «TALLA»). */
  private async asegurarAtributo(em: Consulta, empresaId: number, nombre: string, codigo: string) {
    const [existente] = await em.query(
      `SELECT id_atributo AS id FROM public.atributo
        WHERE empresa_id = $1 AND (LOWER(nombre) = LOWER($2) OR UPPER(codigo) = UPPER($3)) LIMIT 1`,
      [empresaId, nombre, codigo],
    );
    if (existente) return { id: Number(existente.id), nuevo: false };
    const [creado] = await em.query(
      `INSERT INTO public.atributo (empresa_id, nombre, codigo, permite_multiples, genera_variante, obligatorio, estado)
       VALUES ($1, $2, $3, true, true, false, 'activo') RETURNING id_atributo AS id`,
      [empresaId, nombre, codigo],
    );
    return { id: Number(creado.id), nuevo: true };
  }
}
