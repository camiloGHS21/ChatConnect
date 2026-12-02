import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { validarEscalas } from './escala-precio.reglas.js';

/**
 * Precio vigente (RF-06): escala activa de la lista que cubre la cantidad y la fecha; si hay varias, la de
 * mayor cantidad mínima. Misma lógica que la función SQL `public.precio_vigente` (para n8n).
 */
const SQL_ESCALA_VIGENTE = `
  SELECT id_precio, precio, moneda, cantidad_minima, cantidad_maxima
    FROM public.precio
   WHERE empresa_id = $1 AND producto_id = $2 AND lista_precio_id = $3 AND activo
     AND cantidad_minima <= $4 AND (cantidad_maxima IS NULL OR cantidad_maxima >= $4)
     AND (fecha_inicio IS NULL OR fecha_inicio <= $5) AND (fecha_fin IS NULL OR fecha_fin >= $5)
   ORDER BY cantidad_minima DESC, id_precio DESC
   LIMIT 1;`;

/** Escalas de precio por cantidad de un producto (tabla `public.precio`), siempre acotadas a la empresa. */
@Injectable()
export class EscalaPrecioRepository {
  constructor(private readonly dataSource: DataSource) {}

  async listar(empresaId: number, productoId: number) {
    await this.exigirProducto(this.dataSource, empresaId, productoId);
    const filas = await this.dataSource.query(
      `SELECT p.id_precio AS id, p.lista_precio_id, lp.nombre AS nombre_lista, p.cantidad_minima, p.cantidad_maxima,
              p.precio, p.moneda, p.fecha_inicio, p.fecha_fin, p.activo
         FROM public.precio p
         JOIN public.lista_precio lp ON lp.id_lista_precio = p.lista_precio_id AND lp.empresa_id = p.empresa_id
        WHERE p.empresa_id = $1 AND p.producto_id = $2
        ORDER BY p.lista_precio_id, p.cantidad_minima;`,
      [empresaId, productoId],
    );
    return filas.map((f: any) => ({
      ...f,
      id: Number(f.id),
      lista_precio_id: Number(f.lista_precio_id),
      precio: Number(f.precio),
    }));
  }

  /** Reemplaza todas las escalas del producto en una sola transacción (o no cambia nada si algo falla). */
  async reemplazar(empresaId: number, productoId: number, entrada: unknown) {
    const escalas = validarEscalas(entrada);
    await this.dataSource.transaction(async (manager) => {
      await this.exigirProducto(manager, empresaId, productoId);

      const listas = [...new Set(escalas.map((e) => e.lista_precio_id))];
      if (listas.length) {
        const validas = await manager.query(
          `SELECT id_lista_precio FROM public.lista_precio WHERE empresa_id = $1 AND id_lista_precio = ANY($2::bigint[]);`,
          [empresaId, listas],
        );
        const existentes = new Set(validas.map((l: any) => Number(l.id_lista_precio)));
        const ajena = listas.find((id) => !existentes.has(id));
        if (ajena !== undefined) throw new BadRequestException(`La lista de precios ${ajena} no existe en tu empresa`);
      }

      await manager.query(`DELETE FROM public.precio WHERE empresa_id = $1 AND producto_id = $2;`, [empresaId, productoId]);
      for (const e of escalas) {
        await manager.query(
          `INSERT INTO public.precio
             (empresa_id, producto_id, lista_precio_id, precio, cantidad_minima, cantidad_maxima, moneda, fecha_inicio, fecha_fin, activo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);`,
          [empresaId, productoId, e.lista_precio_id, e.precio, e.cantidad_minima, e.cantidad_maxima, e.moneda, e.fecha_inicio, e.fecha_fin, e.activo],
        );
      }
    });
    return this.listar(empresaId, productoId);
  }

  /** Precio unitario aplicable a `cantidad` unidades: escala → precio de la lista → precio base del producto. */
  async calcular(empresaId: number, productoId: number, opciones: { cantidad: unknown; listaPrecioId?: unknown; fecha?: Date }) {
    const cantidad = Number(opciones.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1) throw new BadRequestException('La cantidad debe ser un entero mayor o igual a 1');
    const lista = opciones.listaPrecioId === undefined || opciones.listaPrecioId === '' ? null : Number(opciones.listaPrecioId);
    if (lista !== null && (!Number.isInteger(lista) || lista <= 0)) throw new BadRequestException('lista_precio_id no es válido');
    const fecha = opciones.fecha ?? new Date();

    const producto = await this.exigirProducto(this.dataSource, empresaId, productoId);

    if (lista !== null) {
      const escala = (await this.dataSource.query(SQL_ESCALA_VIGENTE, [empresaId, productoId, lista, cantidad, fecha]))[0];
      if (escala) {
        return { precio: Number(escala.precio), moneda: escala.moneda, cantidad, origen: 'escala', escala_id: Number(escala.id_precio) };
      }
      const deLista = (
        await this.dataSource.query(
          `SELECT precio_venta FROM public.producto_lista_precio WHERE producto_id = $1 AND lista_precio_id = $2 AND estado = 'activo';`,
          [productoId, lista],
        )
      )[0];
      if (deLista) return { precio: Number(deLista.precio_venta), moneda: 'COP', cantidad, origen: 'lista' };
    }
    return { precio: Number(producto.precio_impuesto ?? 0), moneda: 'COP', cantidad, origen: 'producto' };
  }

  private async exigirProducto(db: { query: DataSource['query'] }, empresaId: number, productoId: number) {
    const fila = (
      await db.query(`SELECT id_producto, precio_impuesto FROM public.producto WHERE id_producto = $1 AND empresa_id = $2;`, [productoId, empresaId])
    )[0];
    if (!fila) throw new NotFoundException('Producto no encontrado');
    return fila;
  }
}
