import { useState } from 'react';
import BarraVerVenta from './BarraVerVenta';
import CabeceraVenta from './CabeceraVenta';
import ClienteBarra from './ClienteBarra';
import ClienteHoja from './ClienteHoja';
import PanelProductos from './PanelProductos';
import PantallaVenta from './PantallaVenta';

/** Punto de venta en celular: el catálogo y la venta son dos pantallas, como en el diseño. */
const PosMovil = ({ catalogo, venta, onElegir }) => {
  const [pantalla, setPantalla] = useState('catalogo');
  const [eligiendoCliente, setEligiendoCliente] = useState(false);
  const vacia = venta.lineas.length === 0;

  // Al vaciar o cobrar la venta no queda nada que ver: se vuelve al catálogo.
  if (vacia && pantalla === 'venta') setPantalla('catalogo');

  return (
    <>
      {pantalla === 'venta' ? (
        <PantallaVenta catalogo={catalogo} venta={venta} onVolver={() => setPantalla('catalogo')} onCambiarCliente={() => setEligiendoCliente(true)} />
      ) : (
        <div className="np-pantalla">
          <CabeceraVenta movil />
          <ClienteBarra cliente={venta.cliente} onAbrir={() => setEligiendoCliente(true)} />
          <PanelProductos movil catalogo={catalogo} venta={venta} onElegir={onElegir} />
          {!vacia && <BarraVerVenta venta={venta} onAbrir={() => setPantalla('venta')} />}
        </div>
      )}
      {eligiendoCliente && (
        <ClienteHoja clientes={catalogo.clientes} cliente={venta.cliente} onSeleccionar={venta.setCliente} onCerrar={() => setEligiendoCliente(false)} />
      )}
    </>
  );
};

export default PosMovil;
