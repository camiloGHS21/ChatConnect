export class CrearPedidoItemDto {
  producto_id: number;
  cantidad: number;
  /** Obligatoria cuando el producto tiene variantes. */
  variante_id?: number | null;
  /** Componentes de atributos elegidos (p. ej. color o talla). */
  componentes?: number[];
}

export class CrearPedidoDto {
  /** Sin cliente, el pedido queda a nombre de «Consumidor final». */
  cliente_id?: number | null;
  items: CrearPedidoItemDto[];
  descuento_porcentaje?: number;
  /** `borrador` = guardado para editar, sin reservar inventario · `confirmado` = pedido firme. */
  estado?: 'borrador' | 'pendiente' | 'confirmado';
  tipo_entrega?: 'tienda' | 'domicilio';
  direccion_entrega?: string;
  nota?: string;
}
