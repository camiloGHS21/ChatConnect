import CabeceraVenta from './CabeceraVenta';
import PanelProductos from './PanelProductos';
import PanelVenta from './PanelVenta';

/** Punto de venta en escritorio: productos a la izquierda y la venta actual a la derecha. */
const PosEscritorio = ({ catalogo, venta, onElegir }) => (
  <div className="np-pantalla">
    <CabeceraVenta />
    <div className="np-cuerpo">
      <PanelProductos catalogo={catalogo} venta={venta} onElegir={onElegir} />
      <aside className="np-venta" aria-label="Venta actual">
        <PanelVenta catalogo={catalogo} venta={venta} />
      </aside>
    </div>
  </div>
);

export default PosEscritorio;
