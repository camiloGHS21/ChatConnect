import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { CrearBodegaDto, ActualizarBodegaDto } from '../dto/bodega.dto.js';

export interface BodegaRow {
  id_bodega: number;
  empresa_id: number;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  es_principal: boolean;
  estado: 'activo' | 'inactivo';
  created_at: string;
  updated_at: string;
}

const mapBodega = (r: any): BodegaRow => ({
  id_bodega: Number(r.id_bodega),
  empresa_id: Number(r.empresa_id),
  codigo: r.codigo || 'PRINCIPAL',
  nombre: r.nombre,
  descripcion: r.descripcion || null,
  es_principal: Boolean(r.es_principal),
  estado: r.estado === 'inactivo' ? 'inactivo' : 'activo',
  created_at: r.created_at,
  updated_at: r.updated_at,
});

/**
 * Garantiza que la empresa tenga una bodega Principal y devuelve su ID.
 */
export async function asegurarBodegaPrincipal(
  manager: EntityManager | DataSource,
  empresaId: number,
): Promise<number> {
  const existentes = await manager.query(
    `SELECT id_bodega FROM public.bodega
      WHERE empresa_id = $1 AND estado = 'activo'
      ORDER BY es_principal DESC, id_bodega ASC
      LIMIT 1;`,
    [empresaId],
  );
  if (existentes.length > 0) {
    return Number(existentes[0].id_bodega);
  }

  const porNombre = await manager.query(
    `SELECT id_bodega FROM public.bodega
      WHERE empresa_id = $1 AND lower(nombre) = 'principal'
      LIMIT 1;`,
    [empresaId],
  );
  if (porNombre.length > 0) {
    const id = Number(porNombre[0].id_bodega);
    await manager.query(
      `UPDATE public.bodega SET es_principal = TRUE, estado = 'activo', updated_at = now()
        WHERE id_bodega = $1;`,
      [id],
    );
    return id;
  }

  const [creada] = await manager.query(
    `INSERT INTO public.bodega (empresa_id, codigo, nombre, descripcion, es_principal, estado)
     VALUES ($1, 'PRINCIPAL', 'Principal', 'Bodega principal por defecto', TRUE, 'activo')
     RETURNING id_bodega;`,
    [empresaId],
  );
  return creada?.id_bodega ? Number(creada.id_bodega) : 0;
}

/**
 * Resuelve la bodega a usar: si se envía `bodegaId`, valida que exista y pertenezca a la empresa;
 * si no se envía, devuelve la bodega Principal por defecto.
 */
export async function resolverBodegaId(
  manager: EntityManager | DataSource,
  empresaId: number,
  bodegaId?: number | null,
): Promise<number> {
  if (bodegaId !== undefined && bodegaId !== null && Number.isFinite(Number(bodegaId))) {
    const id = Number(bodegaId);
    const [bodega] = await manager.query(
      `SELECT id_bodega, estado FROM public.bodega
        WHERE id_bodega = $1 AND empresa_id = $2;`,
      [id, empresaId],
    );
    if (!bodega) {
      throw new NotFoundException(`La bodega con ID ${id} no existe.`);
    }
    if (bodega.estado !== 'activo') {
      throw new BadRequestException('La bodega seleccionada está inactiva.');
    }
    return Number(bodega.id_bodega);
  }
  return asegurarBodegaPrincipal(manager, empresaId);
}

@Injectable()
export class BodegaRepository {
  constructor(private readonly dataSource: DataSource) {}

  async listar(empresaId = 1, soloActivas = false): Promise<BodegaRow[]> {
    await asegurarBodegaPrincipal(this.dataSource, empresaId);
    const filtroEstado = soloActivas ? `AND estado = 'activo'` : '';
    const rows = await this.dataSource.query(
      `SELECT id_bodega, empresa_id, codigo, nombre, descripcion, es_principal, estado, created_at, updated_at
         FROM public.bodega
        WHERE empresa_id = $1 ${filtroEstado}
        ORDER BY es_principal DESC, estado ASC, lower(nombre) ASC;`,
      [empresaId],
    );
    return rows.map(mapBodega);
  }

  async crear(empresaId = 1, dto: CrearBodegaDto): Promise<BodegaRow> {
    const nombre = (dto.nombre || '').trim();
    if (!nombre) {
      throw new BadRequestException('El nombre de la bodega es obligatorio.');
    }
    const codigo = (dto.codigo || nombre.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 24) || 'BODEGA').trim();
    const descripcion = dto.descripcion?.trim() || null;

    return this.dataSource.transaction(async (manager) => {
      const [dup] = await manager.query(
        `SELECT id_bodega FROM public.bodega WHERE empresa_id = $1 AND lower(nombre) = lower($2);`,
        [empresaId, nombre],
      );
      if (dup) {
        throw new BadRequestException(`Ya existe una bodega llamada "${nombre}".`);
      }

      const esPrincipal = Boolean(dto.es_principal);
      if (esPrincipal) {
        await manager.query(
          `UPDATE public.bodega SET es_principal = FALSE, updated_at = now() WHERE empresa_id = $1;`,
          [empresaId],
        );
      }

      const [creada] = await manager.query(
        `INSERT INTO public.bodega (empresa_id, codigo, nombre, descripcion, es_principal, estado)
         VALUES ($1, $2, $3, $4, $5, 'activo')
         RETURNING id_bodega, empresa_id, codigo, nombre, descripcion, es_principal, estado, created_at, updated_at;`,
        [empresaId, codigo, nombre, descripcion, esPrincipal],
      );
      return mapBodega(creada);
    });
  }

  async actualizar(empresaId = 1, idBodega: number, dto: ActualizarBodegaDto): Promise<BodegaRow> {
    return this.dataSource.transaction(async (manager) => {
      const [actual] = await manager.query(
        `SELECT * FROM public.bodega WHERE id_bodega = $1 AND empresa_id = $2 FOR UPDATE;`,
        [idBodega, empresaId],
      );
      if (!actual) {
        throw new NotFoundException(`La bodega con ID ${idBodega} no existe.`);
      }

      const nombre = dto.nombre !== undefined ? dto.nombre.trim() : actual.nombre;
      if (!nombre) {
        throw new BadRequestException('El nombre de la bodega no puede estar vacío.');
      }

      if (nombre.toLowerCase() !== String(actual.nombre).toLowerCase()) {
        const [dup] = await manager.query(
          `SELECT id_bodega FROM public.bodega
            WHERE empresa_id = $1 AND lower(nombre) = lower($2) AND id_bodega <> $3;`,
          [empresaId, nombre, idBodega],
        );
        if (dup) {
          throw new BadRequestException(`Ya existe otra bodega llamada "${nombre}".`);
        }
      }

      const estado = dto.estado ?? actual.estado;
      const esPrincipal = dto.es_principal !== undefined ? Boolean(dto.es_principal) : Boolean(actual.es_principal);

      if (actual.es_principal && estado === 'inactivo') {
        throw new BadRequestException('No puedes desactivar la bodega principal. Marca otra como principal primero.');
      }
      if (actual.es_principal && dto.es_principal === false) {
        throw new BadRequestException('Debe existir una bodega principal. Marca otra bodega como principal.');
      }

      if (esPrincipal) {
        await manager.query(
          `UPDATE public.bodega SET es_principal = FALSE, updated_at = now()
            WHERE empresa_id = $1 AND id_bodega <> $2;`,
          [empresaId, idBodega],
        );
      }

      const codigo = dto.codigo !== undefined ? dto.codigo.trim().toUpperCase() || actual.codigo : actual.codigo;
      const descripcion = dto.descripcion !== undefined ? dto.descripcion.trim() || null : actual.descripcion;

      const [updated] = await manager.query(
        `UPDATE public.bodega
            SET nombre = $1, codigo = $2, descripcion = $3, es_principal = $4, estado = $5, updated_at = now()
          WHERE id_bodega = $6 AND empresa_id = $7
          RETURNING id_bodega, empresa_id, codigo, nombre, descripcion, es_principal, estado, created_at, updated_at;`,
        [nombre, codigo, descripcion, esPrincipal, estado, idBodega, empresaId],
      );
      return mapBodega(updated);
    });
  }
}
