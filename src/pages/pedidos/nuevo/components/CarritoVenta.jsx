import { useState } from 'react';
import clsx from 'clsx';
import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';
import ConfirmarEliminar from './ConfirmarEliminar';
import PasosCantidad from './PasosCantidad';
import ProductoImagen from './ProductoImagen';

const Linea = ({ linea, reciente, movil, onCantidad, onEliminar }) => {
  const { producto, cantidad, precio, detalle } = linea;
  const pasos = (
    <PasosCantidad
      valor={cantidad}
      onCambiar={(n) => onCantidad(linea, n)}
      grupo={`Cantidad de ${producto.nombre}`}
      menos={`Quitar una unidad de ${producto.nombre}`}
      mas={`Sumar una unidad de ${producto.nombre}`}
    />
  );
  const importe = <div className="np-importe">{formatoCop(precio * cantidad)}</div>;
  const papelera = (
    <button type="button" className="np-eliminar" onClick={() => onEliminar(linea)} aria-label={`Eliminar ${producto.nombre}`} title="Eliminar producto">
      <IconifyIcon icon="iconamoon:trash" className="fs-18" />
    </button>
  );

  return (
    <div className={clsx('np-linea border-bottom', reciente && 'reciente')}>
      {movil && <ProductoImagen producto={producto} className="np-linea-foto border flex-shrink-0" />}
      <div className="np-linea-nombre">
        <div className="fw-medium text-truncate">{producto.nombre}</div>
        {detalle && <div className="text-primary fw-semibold fs-12 text-truncate">{detalle}</div>}
        <div className="text-muted fs-12">{formatoCop(precio)} c/u</div>
      </div>
      {movil ? <div className="np-linea-derecha"><div className="d-flex align-items-center gap-2">{importe}{papelera}</div>{pasos}</div> : <>{pasos}{importe}{papelera}</>}
    </div>
  );
};

/** Líneas de la venta. En escritorio lleva su título y «Vaciar»; en celular el título está en la cabecera. */
const CarritoVenta = ({ lineas, ultima, onCantidad, onEliminar, onVaciar, movil = false }) => {
  const [pendiente, setPendiente] = useState(null);

  return (
  <>
    {!movil && (
      <div className="d-flex justify-content-between align-items-center mb-2">
        <h5 className="fs-15 fw-semibold mb-0">
          Venta actual · {lineas.length} {lineas.length === 1 ? 'producto' : 'productos'}
        </h5>
        <Button variant="link" size="sm" className="text-danger text-decoration-none p-0" disabled={!lineas.length} onClick={() => setPendiente({ todo: true })}>
          <IconifyIcon icon="iconamoon:trash" className="me-1" />Vaciar
        </Button>
      </div>
    )}
    <div className="np-carrito">
      {!lineas.length && (
        <div className="np-vacio">
          <IconifyIcon icon="mdi:cart-outline" />
          <p className="mb-0">Toca un producto o escanéalo<br />para empezar la venta.</p>
        </div>
      )}
      {lineas.map((linea) => {
        const reciente = ultima?.key === linea.key;
        return <Linea key={reciente ? `${linea.key}-${ultima.vez}` : linea.key} linea={linea} reciente={reciente} movil={movil} onCantidad={onCantidad} onEliminar={(l) => setPendiente({ linea: l })} />;
      })}
    </div>
    {pendiente?.linea && (
      <ConfirmarEliminar
        titulo="¿Eliminar este producto?"
        mensaje={`Se quitará ${pendiente.linea.producto.nombre} de la venta.`}
        onConfirmar={() => onEliminar(pendiente.linea)}
        onCerrar={() => setPendiente(null)}
      />
    )}
    {pendiente?.todo && (
      <ConfirmarEliminar
        titulo="¿Vaciar la venta?"
        mensaje="Se quitarán todos los productos de la venta actual."
        accion="Vaciar"
        onConfirmar={onVaciar}
        onCerrar={() => setPendiente(null)}
      />
    )}
  </>
  );
};

export default CarritoVenta;
