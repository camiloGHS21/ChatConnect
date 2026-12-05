import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  SQL_ATRIBUTOS,
  SQL_IMPUESTOS,
  SQL_VARIANTES,
  mapearAtributos,
  mapearImpuestos,
  precioBaseVariante,
} from './venta-opciones.helper.js';

/**
 * ============================================================================
 * REPOSITORIO DEL CATÁLOGO DE VENTA (Controller ──► Repository ──► PostgreSQL)
 * ============================================================================
 * Lo que se necesita para armar un pedido: productos con imagen, disponibilidad,
 * atributos y variantes, y el árbol de categorías de la empresa.
 */
@Injectable()
export class PedidoCatalogoRepository {
  constructor(private readonly dataSource: DataSource) {}

  async productos(empresaId: number) {
    const filas = await this.dataSource.query(
      `SELECT p.id_producto AS id, p.nombre, p.codigo_interno AS sku, p.precio_base AS precio,
              p.maneja_inventario, p.categoria_id, p.subcategoria_id,
              COALESCE(c.nombre, 'Sin categoría') AS categoria,
              (SELECT r.referencia FROM public.producto_referencia r
                WHERE r.producto_id = p.id_producto AND r.estado = 'activo'
                ORDER BY r.id_producto_referencia LIMIT 1) AS referencia,
              (SELECT b.codigo_barras FROM public.producto_codigo_barras b
                WHERE b.producto_id = p.id_producto AND b.estado = 'activo'
                ORDER BY b.principal DESC, b.id_producto_codigo_barras LIMIT 1) AS codigo_barras,
              (SELECT m.url FROM public.producto_imagen m
                WHERE m.producto_id = p.id_producto AND m.estado = 'activo'
                ORDER BY m.principal DESC, m.orden, m.id_producto_imagen LIMIT 1) AS imagen,
              (SELECT COALESCE(SUM(GREATEST(0, v.existencia - v.reservado)), 0) FROM public.inventario v
                WHERE v.empresa_id = p.empresa_id AND v.producto_id = p.id_producto) AS disponible,
              (${SQL_IMPUESTOS}) AS impuestos,
              (${SQL_ATRIBUTOS}) AS atributos,
              (${SQL_VARIANTES}) AS variantes
         FROM public.producto p
         LEFT JOIN public.categoria c ON c.id_categoria = p.categoria_id
        WHERE p.empresa_id = $1 AND p.estado_producto = 'activo'
        ORDER BY p.nombre ASC`,
      [empresaId],
    );
    return filas.map((f: any) => this.mapearProducto(f));
  }

  /** Todas las categorías y subcategorías activas, tengan o no productos. */
  async categorias(empresaId: number) {
    const filas = await this.dataSource.query(
      `SELECT c.id_categoria AS id, c.nombre, c.icono, c.imagen,
              (SELECT COALESCE(JSON_AGG(JSON_BUILD_OBJECT('id', s.id_subcategoria, 'nombre', s.nombre) ORDER BY s.nombre), '[]'::json)
                 FROM public.subcategoria s
                WHERE s.categoria_id = c.id_categoria AND s.empresa_id = c.empresa_id AND s.estado = 'activo') AS subcategorias
         FROM public.categoria c
        WHERE c.empresa_id = $1 AND c.estado = 'activo'
        ORDER BY c.nombre ASC`,
      [empresaId],
    );
    return filas.map((f: any) => ({
      id: Number(f.id),
      nombre: f.nombre,
      icono: f.icono || null,
      imagen: f.imagen || null,
      subcategorias: (f.subcategorias || []).map((s: any) => ({ id: Number(s.id), nombre: s.nombre })),
    }));
  }

  private mapearProducto(f: any) {
    const precio = Number(f.precio || 0);
    const impuestos = mapearImpuestos(f.impuestos);
    const variantes = (f.variantes || []).map((v: any) => ({
      id: Number(v.id),
      sku: v.sku || '',
      codigo_barras: v.codigo_barras || '',
      referencia: v.referencia || '',
      precio: precioBaseVariante(v.precio_final, precio, impuestos),
      componentes: (v.componentes || []).map(Number),
      disponible: v.disponible === null || v.disponible === undefined ? null : Number(v.disponible),
    }));
    // Sin filas de inventario por variante, todas comparten la existencia del producto.
    const stockPorVariante = variantes.some((v: any) => v.disponible !== null);

    return {
      id: Number(f.id),
      nombre: f.nombre,
      referencia: f.referencia || f.sku || '',
      sku: f.sku || '',
      codigo_barras: f.codigo_barras || '',
      categoria_id: f.categoria_id ? Number(f.categoria_id) : null,
      subcategoria_id: f.subcategoria_id ? Number(f.subcategoria_id) : null,
      categoria: f.categoria,
      precio,
      imagen: f.imagen || null,
      maneja_inventario: Boolean(f.maneja_inventario),
      disponible: Number(f.disponible || 0),
      impuestos,
      atributos: mapearAtributos(f.atributos),
      stock_por_variante: stockPorVariante,
      variantes: variantes.map((v: any) => ({ ...v, disponible: stockPorVariante ? (v.disponible ?? 0) : null })),
    };
  }
}
