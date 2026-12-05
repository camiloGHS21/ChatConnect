export class AjustarStockDto {
  existencia: number;
  motivo?: string;
  /** Obligatoria si el producto lleva inventario por variante; 0 = unidades sin variante asignada. */
  variante_id?: number;
}
