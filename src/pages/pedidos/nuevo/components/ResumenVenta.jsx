import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';

/** Nota de la venta (el desglose de totales ya no se muestra: el total va en el botón de cobro). */
export const NotaVenta = ({ venta }) =>
  venta.nota ? <p className="text-muted fs-12 text-truncate mb-2">Nota: {venta.nota}</p> : null;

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

/** Botón grande de cobro: «Cobrar» a la izquierda y el total bien grande a la derecha. */
export const BotonCobrar = ({ venta, onClick }) => (
  <Button size="lg" className="np-cobrar w-100 d-flex justify-content-between align-items-center" disabled={venta.lineas.length === 0 || venta.guardando} onClick={onClick} title="Cobrar (F12)">
    <span className="d-flex align-items-center gap-2"><IconifyIcon icon="mdi:credit-card-outline" className="fs-22" />Cobrar</span>
    <span key={venta.totales.total} className="np-cobrar-total np-pop" data-testid="total-pagar">{formatoCop(venta.totales.total)}</span>
  </Button>
);
