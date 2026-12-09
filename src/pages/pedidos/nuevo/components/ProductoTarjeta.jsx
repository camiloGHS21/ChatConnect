import clsx from 'clsx';
import { Badge, Button, Card } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';
import { STOCK_BAJO, estaAgotado } from '../utils/ventaCalculo';
import { tieneOpciones } from '../utils/opciones';
import PasosCantidad from './PasosCantidad';
import ProductoImagen from './ProductoImagen';

/** Tarjeta de un producto. En celular, si ya está en la venta, cambia «+» por los pasos de cantidad. */
const ProductoTarjeta = ({ producto: p, indice, enVenta, linea, movil, onAgregar, onCantidad }) => {
  const agotado = estaAgotado(p);
  const pocas = p.maneja_inventario && !agotado && p.disponible < STOCK_BAJO;
  const conPasos = movil && linea && !tieneOpciones(p);

  return (
    <Card
      as="article"
      className={clsx('np-tarjeta mb-0', enVenta && 'activa', agotado && 'agotada')}
      style={{ animationDelay: `${Math.min(indice, 12) * 25}ms` }}
      onClick={() => !agotado && onAgregar(p)}
    >
      <div className="np-foto">
        <ProductoImagen producto={p} />
        {enVenta > 0 && <Badge key={enVenta} pill className="np-marca arriba-izquierda np-pop">×{enVenta}</Badge>}
        {agotado && <Badge bg="danger" className="np-marca arriba-derecha">Agotado</Badge>}
        {pocas && <Badge bg="warning" text="dark" className="np-marca arriba-derecha">Quedan {p.disponible}</Badge>}
        {tieneOpciones(p) && (
          <Badge bg="secondary" className="np-marca abajo-derecha"><IconifyIcon icon="mdi:tune-variant" className="me-1" />Opciones</Badge>
        )}
      </div>
      <Card.Body className="d-flex flex-column p-2">
        <h3 className="fs-14 fw-semibold mb-1 np-nombre" title={p.nombre}>{p.nombre}</h3>
        <div className="text-muted fs-12 text-truncate">{[p.referencia, p.codigo_barras].filter(Boolean).join(' · ')}</div>
        <div className="d-flex justify-content-between align-items-center gap-2 mt-auto pt-2">
          <span className="text-primary fw-bold fs-15">{formatoCop(p.precio)}</span>
          {!conPasos && (
            <Button
              size="sm"
              variant={enVenta ? 'primary' : 'soft-primary'}
              className="np-sumar"
              aria-label={`Agregar ${p.nombre}`}
              disabled={agotado}
              onClick={(e) => {
                e.stopPropagation();
                onAgregar(p);
              }}
            >
              <IconifyIcon icon="iconamoon:sign-plus-bold" />
            </Button>
          )}
        </div>
        {conPasos && (
          <div className="mt-2" role="presentation" onClick={(e) => e.stopPropagation()}>
            <PasosCantidad
              className="np-pasos-tarjeta"
              valor={linea.cantidad}
              onCambiar={(n) => onCantidad(linea, n)}
              grupo={`Cantidad de ${p.nombre}`}
              menos={`Quitar una unidad de ${p.nombre}`}
              mas={`Sumar una unidad de ${p.nombre}`}
            />
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default ProductoTarjeta;
