import { useState } from 'react';
import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import useDialogoVenta from '../useDialogoVenta';
import BannerEdicion from './BannerEdicion';
import CarritoVenta from './CarritoVenta';
import ConfirmarEliminar from './ConfirmarEliminar';
import ClienteTarjeta from './ClienteTarjeta';
import DialogosVenta from './DialogosVenta';
import { AccionesVenta, BotonCobrar, NotaVenta } from './ResumenVenta';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Pantalla de venta del celular: cliente, líneas, ajustes y cobro. */
const PantallaVenta = ({ catalogo, venta, onVolver, onCambiarCliente }) => {
  const [dialogo, setDialogo] = useDialogoVenta(venta.lineas.length === 0);
  const [confirmarVaciar, setConfirmarVaciar] = useState(false);

  return (
    <div className="np-pantalla">
      <header className="np-cabecera np-cabecera-venta">
        <Button variant="light" className="np-volver" onClick={onVolver} aria-label="Volver al catálogo" title="Volver al catálogo">
          <IconifyIcon icon="iconamoon:arrow-left-2" className="fs-20" />
        </Button>
        <div className="np-cabecera-titulo">
          <h1 className="np-empresa">Venta actual</h1>
          <span className="np-cabecera-sub">{plural(venta.lineas.length, 'producto', 'productos')} · {plural(venta.unidades, 'unidad', 'unidades')}</span>
        </div>
        <Button variant="soft-danger" size="sm" className="np-vaciar" disabled={!venta.lineas.length} onClick={() => setConfirmarVaciar(true)}>
          <IconifyIcon icon="iconamoon:trash" className="me-1" />Vaciar
        </Button>
      </header>

      <BannerEdicion venta={venta} />
      <div className="np-pantalla-cuerpo">
        <ClienteTarjeta cliente={venta.cliente} setClientes={catalogo.setClientes} onSeleccionar={venta.setCliente} onCambiar={onCambiarCliente} />
        <section className="np-tarjeta-bloque np-lineas" aria-label="Productos de la venta">
          <CarritoVenta movil lineas={venta.lineas} ultima={venta.ultima} onCantidad={venta.fijarCantidad} onEliminar={(l) => venta.fijarCantidad(l, 0)} onVaciar={venta.vaciar} />
        </section>
        <AccionesVenta venta={venta} onDialogo={setDialogo} className="np-acciones-movil" />
      </div>

      <footer className="np-pie-venta">
        <NotaVenta venta={venta} />
        <BotonCobrar venta={venta} onClick={() => setDialogo('cobro')} />
      </footer>
      {confirmarVaciar && (
        <ConfirmarEliminar
          titulo="¿Vaciar la venta?"
          mensaje="Se quitarán todos los productos de la venta actual."
          accion="Vaciar"
          onConfirmar={venta.vaciar}
          onCerrar={() => setConfirmarVaciar(false)}
        />
      )}
      <DialogosVenta dialogo={dialogo} venta={venta} onCerrar={() => setDialogo(null)} />
    </div>
  );
};

export default PantallaVenta;
