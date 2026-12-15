import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { opcionesDeExistencia, variantePorComponentes } from './inventario-atributos.helper.js';
import { SIN_VARIANTE, SQL_STOCK_POR_VARIANTE, mapearStockPorVariante } from './inventario-variantes.helper.js';

@Injectable()
export class InventarioRepository {
  private readonly logger = new Logger(InventarioRepository.name);

  constructor(private readonly dataSource: DataSource) {}

  /**
   * Lista todos los productos con su stock físico, reservado por WhatsApp y disponible.
   */
  async listar(empresaId = 1, filtros?: { search?: string; filterLevel?: string }) {
    let sql = `
      SELECT
        p.id_producto AS id,
        p.id_producto,
        p.nombre,
        COALESCE(p.codigo_interno, CONCAT('FER-', LPAD(p.id_producto::text, 4, '0'))) AS sku,
        COALESCE(c.nombre, 'Sin categoría') AS categoria,
        COALESCE(inv.existencia, 0)::int AS existencia,
        COALESCE(inv.reservado, 0)::int AS reservado,
        GREATEST(0, COALESCE(inv.existencia, 0) - COALESCE(inv.reservado, 0))::int AS disponible,
        p.stock_minimo::int AS stock_minimo,
        p.stock_maximo::int AS stock_maximo,
        p.maneja_inventario,
        p.precio_base::numeric AS precio,
        p.costo_base::numeric AS costo,
        img.url AS imagen_url,
        (${SQL_STOCK_POR_VARIANTE}) AS variantes,
        COALESCE(inv.updated_at, p.updated_at) AS updated_at
      FROM public.producto p
      LEFT JOIN public.categoria c ON c.id_categoria = p.categoria_id
      LEFT JOIN (
        SELECT
          producto_id,
          SUM(existencia) AS existencia,
          SUM(reservado) AS reservado,
          MAX(updated_at) AS updated_at
        FROM public.inventario
        WHERE empresa_id = $1
        GROUP BY producto_id
      ) inv ON inv.producto_id = p.id_producto
      LEFT JOIN (
        SELECT DISTINCT ON (producto_id) producto_id, url
        FROM public.producto_imagen
        WHERE estado = 'activo'
        ORDER BY producto_id, principal DESC, orden ASC, id_producto_imagen ASC
      ) img ON img.producto_id = p.id_producto
      WHERE p.empresa_id = $1 AND p.estado_producto = 'activo'
    `;

    const params: any[] = [empresaId];

    if (filtros?.search && filtros.search.trim()) {
      params.push(`%${filtros.search.trim().toLowerCase()}%`);
      sql += ` AND (
        LOWER(p.nombre) LIKE $${params.length}
        OR LOWER(COALESCE(p.codigo_interno, '')) LIKE $${params.length}
        OR LOWER(COALESCE(c.nombre, '')) LIKE $${params.length}
      )`;
    }

    if (filtros?.filterLevel === 'critical') {
      sql += ` AND GREATEST(0, COALESCE(inv.existencia, 0) - COALESCE(inv.reservado, 0)) <= 5`;
    } else if (filtros?.filterLevel === 'normal') {
      sql += ` AND GREATEST(0, COALESCE(inv.existencia, 0) - COALESCE(inv.reservado, 0)) > 5`;
    }

    sql += ` ORDER BY p.id_producto ASC`;

    const rows = await this.dataSource.query(sql, params);

    return rows.map((r: any) => ({
      id: Number(r.id),
      producto_id: Number(r.id_producto),
      nombre: r.nombre,
      sku: r.sku,
      categoria: r.categoria,
      existencia: Number(r.existencia || 0),
      reservado: Number(r.reservado || 0),
      disponible: Number(r.disponible || 0),
      stock_minimo: Number(r.stock_minimo || 0),
      stock_maximo: Number(r.stock_maximo || 0),
      maneja_inventario: Boolean(r.maneja_inventario),
      precio: Number(r.precio || 0),
      costo: Number(r.costo || 0),
      imagen_url: r.imagen_url || null,
      variantes: mapearStockPorVariante(r.variantes),
      updated_at: r.updated_at,
    }));
  }

  /**
   * Obtiene las métricas KPI agregadas de inventario en tiempo real.
   */
  async obtenerKpis(empresaId = 1) {
    const sql = `
      WITH inventario_prod AS (
        SELECT
          p.id_producto,
          COALESCE(inv.existencia, 0)::int AS existencia,
          COALESCE(inv.reservado, 0)::int AS reservado,
          GREATEST(0, COALESCE(inv.existencia, 0) - COALESCE(inv.reservado, 0))::int AS disponible
        FROM public.producto p
        LEFT JOIN (
          SELECT
            producto_id,
            SUM(existencia) AS existencia,
            SUM(reservado) AS reservado
          FROM public.inventario
          WHERE empresa_id = $1
          GROUP BY producto_id
        ) inv ON inv.producto_id = p.id_producto
        WHERE p.empresa_id = $1 AND p.estado_producto = 'activo'
      )
      SELECT
        COUNT(*)::int AS total_productos,
        COALESCE(SUM(existencia), 0)::int AS total_existencia,
        COALESCE(SUM(reservado), 0)::int AS total_reservado,
        COALESCE(SUM(disponible), 0)::int AS total_disponible,
        COUNT(CASE WHEN disponible <= 5 THEN 1 END)::int AS total_criticos
      FROM inventario_prod;
    `;

    const rows = await this.dataSource.query(sql, [empresaId]);
    const r = rows[0] || {};

    return {
      totalProductos: Number(r.total_productos || 0),
      totalExistencia: Number(r.total_existencia || 0),
      totalReservado: Number(r.total_reservado || 0),
      totalDisponible: Number(r.total_disponible || 0),
      totalCriticos: Number(r.total_criticos || 0),
    };
  }

  /**
   * Ajusta la existencia física de un producto de forma atómica (RNF-04): una sola transacción que
   * bloquea las filas de inventario del producto (SELECT ... FOR UPDATE) para que un ajuste no se
   * cruce con una reserva simultánea, y que no deja la existencia por debajo de lo ya reservado.
   * Si el producto lleva inventario por variante, exige `varianteId` y no toca las demás.
   * Con `sumar = true`, `nuevaExistencia` es la cantidad a AGREGAR y se suma a la existencia que haya
   * en ese momento dentro de la transacción, así no pisa ventas o reservas simultáneas.
   */
  async ajustarStock(
    productoId: number,
    nuevaExistencia: number,
    empresaId = 1,
    varianteId?: number,
    sumar = false,
    componentes?: number[],
  ) {
    if (sumar) {
      // Con `sumar`, una cantidad negativa retira unidades de lo que haya.
      if (!Number.isInteger(nuevaExistencia) || nuevaExistencia === 0) {
        throw new BadRequestException('La cantidad debe ser un entero distinto de cero.');
      }
      if (nuevaExistencia < 0 && componentes?.length) {
        throw new BadRequestException('Para quitar unidades indica la variante.');
      }
    } else if (!Number.isInteger(nuevaExistencia) || nuevaExistencia < 0) {
      throw new BadRequestException('La existencia física debe ser un entero mayor o igual a cero.');
    }
    if (varianteId !== undefined && (!Number.isInteger(varianteId) || varianteId < 0)) {
      throw new BadRequestException('La variante indicada no es válida.');
    }

    const producto = await this.dataSource.transaction(async (manager) => {
      const prod = await manager.query(
        `SELECT id_producto, nombre FROM public.producto WHERE id_producto = $1 AND empresa_id = $2;`,
        [productoId, empresaId],
      );
      if (!prod || prod.length === 0) {
        throw new NotFoundException(`El producto con ID ${productoId} no existe.`);
      }

      // Con opciones elegidas (talla, color…) se ajusta la variante que las combina, creándola si falta.
      const porOpciones = componentes?.length
        ? await variantePorComponentes(manager, empresaId, productoId, componentes)
        : undefined;
      if (porOpciones) varianteId = porOpciones;

      const todas = await manager.query(
        `SELECT id_inventario, producto_variante_id, existencia, reservado FROM public.inventario
          WHERE empresa_id = $1 AND producto_id = $2
          ORDER BY id_inventario ASC
          FOR UPDATE;`,
        [empresaId, productoId],
      );
      const filas = porOpciones
        ? todas.filter((f: any) => Number(f.producto_variante_id) === porOpciones)
        : await this.filasDelAjuste(manager, todas, prod[0].nombre, productoId, varianteId);

      const reservado = filas.reduce((suma: number, f: any) => suma + Number(f.reservado || 0), 0);
      if (sumar) {
        const actual = filas.reduce((suma: number, f: any) => suma + Number(f.existencia || 0), 0);
        if (actual + nuevaExistencia < 0) {
          throw new BadRequestException(`No puedes quitar ${-nuevaExistencia}: solo hay ${actual} unidad(es).`);
        }
        nuevaExistencia = actual + nuevaExistencia;
      }
      if (nuevaExistencia < reservado) {
        throw new BadRequestException(
          `No puedes dejar la existencia en ${nuevaExistencia}: hay ${reservado} unidad(es) reservada(s) por pedidos.`,
        );
      }

      if (filas.length === 0 && varianteId) {
        await manager.query(
          `INSERT INTO public.inventario (empresa_id, producto_id, producto_variante_id, existencia, reservado, updated_at) VALUES ($1, $2, $3, $4, 0, now());`,
          [empresaId, productoId, varianteId, nuevaExistencia],
        );
      } else if (filas.length === 0) {
        await manager.query(
          `INSERT INTO public.inventario (empresa_id, producto_id, existencia, reservado, updated_at) VALUES ($1, $2, $3, 0, now());`,
          [empresaId, productoId, nuevaExistencia],
        );
      } else {
        // Dentro del alcance ajustado, existencia y reservas quedan en la primera fila: reservado <= existencia siempre se cumple.
        await manager.query(
          `UPDATE public.inventario SET existencia = $1, reservado = $2, updated_at = now() WHERE id_inventario = $3;`,
          [nuevaExistencia, reservado, filas[0].id_inventario],
        );
        for (const extra of filas.slice(1)) {
          await manager.query(
            `UPDATE public.inventario SET existencia = 0, reservado = 0, updated_at = now() WHERE id_inventario = $1;`,
            [extra.id_inventario],
          );
        }
      }
      return prod[0];
    });

    // Consulta el estado actualizado del producto (ya confirmado)
    const updated = await this.listar(empresaId, { search: producto.nombre });
    return updated.find((p: any) => p.producto_id === productoId) || {
      producto_id: productoId,
      existencia: nuevaExistencia,
    };
  }

  /** Atributos y variantes que se pueden elegir al agregar existencias de un producto. */
  async opcionesDeExistencia(productoId: number, empresaId = 1) {
    const [producto] = await this.dataSource.query(
      `SELECT 1 FROM public.producto WHERE id_producto = $1 AND empresa_id = $2;`,
      [productoId, empresaId],
    );
    if (!producto) throw new NotFoundException(`El producto con ID ${productoId} no existe.`);
    return opcionesDeExistencia(this.dataSource, empresaId, productoId);
  }

  /** Filas que toca un ajuste: todas si el stock es común; solo las de la variante si se lleva por variante. */
  private async filasDelAjuste(
    manager: EntityManager,
    filas: any[],
    nombre: string,
    productoId: number,
    varianteId?: number,
  ) {
    if (!filas.some((f) => f.producto_variante_id)) {
      if (varianteId) {
        throw new BadRequestException(`"${nombre}" no lleva inventario por variante: ajusta la existencia total.`);
      }
      return filas;
    }
    if (varianteId === undefined) {
      throw new BadRequestException(`"${nombre}" lleva el inventario por variante: elige cuál ajustar.`);
    }
    const propias = filas.filter((f) => Number(f.producto_variante_id ?? SIN_VARIANTE) === varianteId);
    if (propias.length) return propias;

    const existe = varianteId
      ? await manager.query(
          `SELECT 1 FROM public.producto_variante WHERE id_producto_variante = $1 AND producto_id = $2;`,
          [varianteId, productoId],
        )
      : [];
    if (!existe.length) {
      throw new BadRequestException(`Esa variante no pertenece a "${nombre}".`);
    }
    return propias;
  }
}
