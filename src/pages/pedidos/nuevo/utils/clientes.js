export const CONSUMIDOR_FINAL = { id: null, nombre: 'Consumidor final' };
const PEDIDOS_CLIENTE_FRECUENTE = 3;

/** Segunda línea del cliente: documento o WhatsApp y, si compra seguido, «Cliente frecuente». */
export const detalleCliente = (c) =>
  [
    c.numero_documento ? `${c.tipo_documento || 'CC'} ${c.numero_documento}` : c.whatsapp,
    c.pedidos_count >= PEDIDOS_CLIENTE_FRECUENTE ? 'Cliente frecuente' : null,
  ].filter(Boolean).join(' · ') || 'Venta sin identificar';

/** El cliente que devuelve el modal de alta, con el id numérico que usa la venta. */
export const clienteCreado = (creado) => ({ ...creado, id: Number(creado.id ?? creado.id_tercero) });
