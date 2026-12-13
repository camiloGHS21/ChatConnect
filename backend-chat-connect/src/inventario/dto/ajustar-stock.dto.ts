export class AjustarStockDto {
  /** Existencia final que debe quedar (ajuste absoluto). Se ignora si viene `incremento`. */
  existencia?: number;
  /** Unidades a agregar a la existencia actual (entrada de mercancía). */
  incremento?: number;
  motivo?: string;
  /** Obligatoria si el producto lleva inventario por variante; 0 = unidades sin variante asignada. */
  variante_id?: number;
  /** Opciones elegidas (p. ej. talla M): se usa o se crea la variante que las combina. */
  componentes?: number[];
}
