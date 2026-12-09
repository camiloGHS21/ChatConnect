import ModalAjusteVenta from './ModalAjusteVenta';
import ModalCobro from './ModalCobro';

/** Los diálogos de la venta: descuento, nota y confirmación del cobro. */
const DialogosVenta = ({ dialogo, venta, onCerrar }) => (
  <>
    {(dialogo === 'descuento' || dialogo === 'nota') && (
      <ModalAjusteVenta
        tipo={dialogo}
        valorInicial={dialogo === 'descuento' ? venta.descuento : venta.nota}
        onGuardar={dialogo === 'descuento' ? venta.setDescuento : venta.setNota}
        onCerrar={onCerrar}
      />
    )}
    {dialogo === 'cobro' && (
      <ModalCobro cliente={venta.cliente} total={venta.totales.total} guardando={venta.guardando} onConfirmar={venta.guardar} onCerrar={onCerrar} />
    )}
  </>
);

export default DialogosVenta;
