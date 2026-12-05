import { useState } from 'react';
import { Button, Modal } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';
import { calcularTotales } from '../utils/ventaCalculo';
import {
  alternarOpcion, faltantes, seleccionInicial, stockDisponible, varianteElegida, variantesSinAtributos,
} from '../utils/opciones';
import GruposOpciones from './GruposOpciones';
import PasosCantidad from './PasosCantidad';
import ProductoImagen from './ProductoImagen';

/** Ventana para elegir atributos o variante antes de agregar. Se monta solo mientras está abierta. */
const SelectorOpciones = ({ producto, varianteInicial, disponiblePara, onAgregar, onCerrar }) => {
  const [seleccion, setSeleccion] = useState(() => seleccionInicial(producto, varianteInicial));
  const [varianteId, setVarianteId] = useState(varianteInicial?.id || null);
  const [cantidad, setCantidad] = useState(1);

  const variante = varianteElegida(producto, seleccion, varianteId);
  const pendientes = faltantes(producto, seleccion, variante);
  const listo = pendientes.length === 0;
  const precio = variante ? variante.precio : producto.precio;
  const maximo = listo ? disponiblePara(producto, variante, null) : stockDisponible(producto, null);
  const unidades = Math.min(cantidad, Math.max(1, maximo));
  const { total } = calcularTotales([{ producto, precio, cantidad: unidades }]);

  const enviar = (e) => {
    e.preventDefault();
    if (!listo || maximo <= 0) return;
    const deVariante = new Set(variante?.componentes || []);
    const componentes = seleccion.filter((id) => !deVariante.has(id));
    onAgregar(producto, { variante, componentes, cantidad: unidades });
    onCerrar();
  };

  let accion = `Agregar · ${formatoCop(total)}`;
  if (!listo) accion = `Elige ${pendientes[0]}`;
  else if (maximo <= 0) accion = 'Sin stock disponible';

  return (
    <Modal show onHide={onCerrar} centered size="lg" className="np-modal" aria-labelledby="np-opciones-titulo">
      <form onSubmit={enviar} className="np-selector">
        <div className="np-selector-foto border-end">
          <ProductoImagen producto={producto} />
        </div>
        <div className="np-selector-detalle">
          <button type="button" className="btn-close np-cerrar" aria-label="Cerrar" onClick={onCerrar} />
          <div className="text-muted fs-12">{[producto.categoria, variante?.sku || producto.referencia].filter(Boolean).join(' · ')}</div>
          <h4 id="np-opciones-titulo" className="fw-bold mt-1 me-4 mb-2">{producto.nombre}</h4>
          <div className="d-flex align-items-baseline gap-3 mb-3">
            <span key={precio} className="d-inline-block text-primary fs-24 fw-bold np-pop">{formatoCop(precio)}</span>
            {producto.maneja_inventario && listo && (
              <span className={`fs-13 ${maximo > 0 ? 'text-muted' : 'text-danger'}`}>{maximo > 0 ? `${maximo} disponibles` : 'Agotado'}</span>
            )}
          </div>

          <GruposOpciones
            producto={producto}
            seleccion={seleccion}
            porCodigo={variantesSinAtributos(producto)}
            varianteId={varianteId}
            onVariante={setVarianteId}
            onOpcion={(atributo, id) => setSeleccion((s) => alternarOpcion(producto, s, atributo, id))}
          />

          <div className="d-flex gap-2 mt-auto pt-3">
            <PasosCantidad size="lg" valor={unidades} minimo={1} maximo={maximo} onCambiar={setCantidad} grupo="Cantidad" menos="Una unidad menos" mas="Una unidad más" />
            <Button type="submit" className="flex-grow-1 fw-semibold" disabled={!listo || maximo <= 0}>
              {listo && maximo > 0 && <IconifyIcon icon="mdi:cart-plus" className="fs-20 me-2" />}
              {accion}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};

export default SelectorOpciones;
