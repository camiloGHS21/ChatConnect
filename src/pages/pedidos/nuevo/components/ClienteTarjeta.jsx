import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { CONSUMIDOR_FINAL, detalleCliente } from '../utils/clientes';
import ClienteAcciones from './ClienteAcciones';

/** Tarjeta de cliente de la pantalla de venta (celular), con «Cambiar» y los atajos de alta. */
const ClienteTarjeta = ({ cliente, setClientes, onSeleccionar, onCambiar }) => {
  const actual = cliente || CONSUMIDOR_FINAL;

  return (
    <section className="np-tarjeta-bloque" aria-label="Cliente del pedido">
      <div className="text-muted text-uppercase fw-semibold fs-11 mb-2">Cliente</div>
      <div className="d-flex align-items-center gap-3">
        <span className="np-avatar bg-primary-subtle text-primary rounded-circle fs-20"><IconifyIcon icon="iconamoon:profile" /></span>
        <div className="np-recorte flex-grow-1">
          <div className="fw-semibold text-truncate">{actual.nombre}</div>
          <div className="text-muted fs-12 text-truncate">{detalleCliente(actual)}</div>
        </div>
        <Button variant="outline-primary" size="sm" onClick={onCambiar}>Cambiar</Button>
      </div>
      <ClienteAcciones setClientes={setClientes} onSeleccionar={onSeleccionar} />
    </section>
  );
};

export default ClienteTarjeta;
