import { useEffect, useState } from 'react';
import { Badge, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';
import CarritoVenta from './CarritoVenta';
import ClienteSelector from './ClienteSelector';
import ModalAjusteVenta from './ModalAjusteVenta';
import ModalCobro from './ModalCobro';

const Fila = ({ label, valor, className = '' }) => (
  <div className="d-flex justify-content-between mb-2">
    <span className="text-muted">{label}</span>
    <span className={className}>{valor}</span>
  </div>
);

const PanelVenta = ({ catalogo, venta }) => {
  const { lineas, totales, guardando } = venta;
  const [dialogo, setDialogo] = useState(null);
  const vacia = lineas.length === 0;

  useEffect(() => {
    const alPresionar = (e) => {
      if (e.key !== 'F12') return;
      e.preventDefault();
      if (!vacia) setDialogo((actual) => actual || 'cobro');
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, [vacia]);

  const acciones = [
    { label: 'Descuento', icono: 'mdi:percent-outline', onClick: () => setDialogo('descuento') },
    { label: 'En espera', icono: 'iconamoon:player-pause', onClick: () => venta.guardar({ estado: 'pendiente' }) },
    { label: 'Nota', icono: 'iconamoon:file', onClick: () => setDialogo('nota') },
  ];

  return (
    <>
      <div className="np-bloque border-bottom">
        {venta.ventas > 0 && (
          <Badge key={venta.ventas} bg="warning-subtle" text="warning" className="float-end np-pop">
            <IconifyIcon icon="mdi:fire" className="me-1" />
            {venta.ventas} {venta.ventas === 1 ? 'pedido' : 'pedidos'} en esta sesión
          </Badge>
        )}
        <ClienteSelector clientes={catalogo.clientes} setClientes={catalogo.setClientes} cliente={venta.cliente} onSeleccionar={venta.setCliente} />
      </div>
      <div className="np-bloque np-bloque-carrito">
        <CarritoVenta lineas={lineas} ultima={venta.ultima} onCantidad={venta.fijarCantidad} onVaciar={venta.vaciar} />
      </div>
      <div className="np-bloque border-top bg-light bg-opacity-50">
        <Fila label="Subtotal" valor={formatoCop(totales.subtotal)} />
        <Fila label={`Descuento (${venta.descuento}%)`} valor={`- ${formatoCop(totales.descuento)}`} className="text-danger" />
        <Fila label={totales.etiquetaImpuesto} valor={formatoCop(totales.impuesto)} />
        <div className="d-flex justify-content-between align-items-center my-3">
          <span className="fw-semibold fs-16">Total a pagar</span>
          <span key={totales.total} className="np-total np-pop" data-testid="total-pagar">{formatoCop(totales.total)}</span>
        </div>
        {venta.nota && <p className="text-muted fs-12 text-truncate mb-2">Nota: {venta.nota}</p>}
        <div className="d-flex gap-2 mb-2">
          {acciones.map((a) => (
            <Button key={a.label} variant="outline-secondary" className="flex-fill text-nowrap px-1" disabled={vacia || guardando} onClick={a.onClick}>
              <IconifyIcon icon={a.icono} className="me-1" />{a.label}
            </Button>
          ))}
        </div>
        <Button size="lg" className="w-100 d-flex justify-content-between align-items-center py-3" disabled={vacia || guardando} onClick={() => setDialogo('cobro')}>
          <span className="d-flex align-items-center gap-2"><IconifyIcon icon="mdi:credit-card-outline" className="fs-22" />Cobrar</span>
          <span className="fs-14 opacity-75">{formatoCop(totales.total)} · F12</span>
        </Button>
      </div>

      {(dialogo === 'descuento' || dialogo === 'nota') && (
        <ModalAjusteVenta
          tipo={dialogo}
          valorInicial={dialogo === 'descuento' ? venta.descuento : venta.nota}
          onGuardar={dialogo === 'descuento' ? venta.setDescuento : venta.setNota}
          onCerrar={() => setDialogo(null)}
        />
      )}
      {dialogo === 'cobro' && (
        <ModalCobro cliente={venta.cliente} total={totales.total} guardando={guardando} onConfirmar={venta.guardar} onCerrar={() => setDialogo(null)} />
      )}
    </>
  );
};

export default PanelVenta;
