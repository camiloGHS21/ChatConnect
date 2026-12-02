/** Una escala de precio: desde cuántas unidades, hasta cuántas (vacío = sin tope) y a qué precio unitario. */
export class EscalaPrecioDto {
  lista_precio_id: number;
  cantidad_minima: number;
  cantidad_maxima?: number | null;
  precio: number;
  /** Código ISO de 3 letras; COP por defecto. */
  moneda?: string;
  /** Vigencia opcional (ISO 8601). Vacío = sin límite. */
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
  activo?: boolean;
}

export class ReemplazarEscalasDto {
  escalas: EscalaPrecioDto[];
}
