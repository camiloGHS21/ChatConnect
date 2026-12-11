import { Badge } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import useDialogoVenta from '../useDialogoVenta';
import BannerEdicion from './BannerEdicion';
import CarritoVenta from './CarritoVenta';
import ClienteSelector from './ClienteSelector';
import DialogosVenta from './DialogosVenta';
import { AccionesVenta, BotonCobrar, NotaVenta } from './ResumenVenta';

/** Panel derecho de la venta en escritorio: cliente, líneas, totales y cobro. */
const PanelVenta = ({ catalogo, venta }) => {
  const [dialogo, setDialogo] = useDialogoVenta(venta.lineas.length === 0);

  return (
    <>
      <BannerEdicion venta={venta} />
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
        <CarritoVenta lineas={venta.lineas} ultima={venta.ultima} onCantidad={venta.fijarCantidad} onEliminar={(l) => venta.fijarCantidad(l, 0)} onVaciar={venta.vaciar} />
      </div>
      <div className="np-bloque np-bloque-resumen border-top">
        <NotaVenta venta={venta} />
        <AccionesVenta venta={venta} onDialogo={setDialogo} />
        <BotonCobrar venta={venta} onClick={() => setDialogo('cobro')} />
      </div>
      <DialogosVenta dialogo={dialogo} venta={venta} onCerrar={() => setDialogo(null)} />
    </>
  );
};

export default PanelVenta;
