import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';

const Fila = ({ label, valor, className = '' }) => (
  <div className="d-flex justify-content-between mb-2">
    <span className="text-muted">{label}</span>
    <span className={className}>{valor}</span>
  </div>
);

/** Subtotal, descuento, impuesto y total a pagar. */
export const TotalesVenta = ({ venta }) => {
  const { totales } = venta;
  return (
    <>
      <Fila label="Subtotal" valor={formatoCop(totales.subtotal)} />
      <Fila label={`Descuento (${venta.descuento}%)`} valor={`- ${formatoCop(totales.descuento)}`} className="text-danger" />
      <Fila label={totales.etiquetaImpuesto} valor={formatoCop(totales.impuesto)} />
      <div className="d-flex justify-content-between align-items-center my-3">
        <span className="fw-semibold fs-16">Total a pagar</span>
        <span key={totales.total} className="np-total np-pop" data-testid="total-pagar">{formatoCop(totales.total)}</span>
      </div>
      {venta.nota && <p className="text-muted fs-12 text-truncate mb-2">Nota: {venta.nota}</p>}
    </>
  );
};

/** Descuento, venta en espera y nota. */
export const AccionesVenta = ({ venta, onDialogo, className = 'mb-2' }) => {
  const deshabilitado = venta.lineas.length === 0 || venta.guardando;
  const acciones = [
    { label: 'Descuento', icono: 'mdi:percent-outline', onClick: () => onDialogo('descuento') },
    { label: 'En espera', icono: 'iconamoon:player-pause', onClick: () => venta.guardar({ estado: 'pendiente' }) },
    { label: 'Nota', icono: 'iconamoon:file', onClick: () => onDialogo('nota') },
  ];
  return (
    <div className={`d-flex gap-2 ${className}`}>
      {acciones.map((a) => (
        <Button key={a.label} variant="outline-secondary" className="np-accion flex-fill text-nowrap px-1" disabled={deshabilitado} onClick={a.onClick}>
          <IconifyIcon icon={a.icono} className="me-1" />{a.label}
        </Button>
      ))}
    </div>
  );
};

/** Botón grande de cobro: en escritorio muestra el atajo F12, en celular el total en el texto. */
export const BotonCobrar = ({ venta, onClick, movil = false }) => (
  <Button size="lg" className="w-100 d-flex justify-content-center justify-content-lg-between align-items-center py-3" disabled={venta.lineas.length === 0 || venta.guardando} onClick={onClick}>
    <span className="d-flex align-items-center gap-2"><IconifyIcon icon="mdi:credit-card-outline" className="fs-22" />Cobrar{movil && ` ${formatoCop(venta.totales.total)}`}</span>
    {!movil && <span className="fs-14 opacity-75">{formatoCop(venta.totales.total)} · F12</span>}
  </Button>
);
