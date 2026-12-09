import clsx from 'clsx';
import { Badge, Button, Card } from 'react-bootstrap';
import ReactTable from '@/components/Table';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';
import { STOCK_BAJO, estaAgotado } from '../utils/ventaCalculo';
import { tieneOpciones } from '../utils/opciones';
import ProductoImagen from './ProductoImagen';

const FILAS = [10, 25, 50];

const Stock = ({ producto }) => {
  if (!producto.maneja_inventario) return <span className="text-muted">—</span>;
  if (estaAgotado(producto)) return <span className="text-danger fw-semibold">Agotado</span>;
  return <span className={producto.disponible < STOCK_BAJO ? 'text-warning fw-bold' : 'text-muted'}>{producto.disponible} und</span>;
};

const Sumar = ({ producto, enVenta, onAgregar }) => (
  <Button
    size="sm"
    variant={enVenta ? 'primary' : 'outline-secondary'}
    className="np-sumar"
    aria-label={`Agregar ${producto.nombre}`}
    disabled={estaAgotado(producto)}
    onClick={() => onAgregar(producto)}
  >
    <IconifyIcon icon="iconamoon:sign-plus-bold" />
  </Button>
);

const EnVenta = ({ cantidad }) => (
  <Badge key={cantidad} bg="primary-subtle" text="primary" className="np-pop">En venta ×{cantidad}</Badge>
);

const columnas = (cantidadDe, onAgregar) => [
  {
    header: 'Producto',
    cell: ({ row: { original: p } }) => {
      const enVenta = cantidadDe(p.id);
      return (
        <div className="d-flex align-items-center gap-3">
          <ProductoImagen producto={p} className="avatar-sm border flex-shrink-0" />
          <div>
            <h5 className="fs-14 mb-1">{p.nombre}</h5>
            <span className="fs-12 text-muted">{p.categoria}{tieneOpciones(p) ? ' · Con opciones' : ''}</span>
          </div>
          {enVenta > 0 && <EnVenta cantidad={enVenta} />}
        </div>
      );
    },
  },
  { header: 'Referencia', cell: ({ row: { original: p } }) => <span className="text-nowrap">{p.referencia || '—'}</span> },
  { header: 'Código de barras', cell: ({ row: { original: p } }) => <span className="text-muted">{p.codigo_barras || '—'}</span> },
  { header: 'Stock', cell: ({ row: { original: p } }) => <span className="text-nowrap"><Stock producto={p} /></span> },
  { header: 'Precio', cell: ({ row: { original: p } }) => <span className="text-primary fw-bold">{formatoCop(p.precio)}</span> },
  {
    id: 'agregar',
    header: () => <span className="visually-hidden">Agregar</span>,
    cell: ({ row: { original: p } }) => <Sumar producto={p} enVenta={cantidadDe(p.id) > 0} onAgregar={onAgregar} />,
  },
];

/** La misma tabla paginada que usa Productos; las filas que ya están en la venta van resaltadas. */
export const ProductosLista = ({ productos, cantidadDe, onAgregar }) => (
  <Card className="overflow-hidden mb-0 np-tabla">
    <ReactTable
      columns={columnas(cantidadDe, onAgregar)}
      data={productos}
      pageSize={FILAS[0]}
      rowsPerPageList={FILAS}
      tableClass="align-middle mb-0"
      theadClass="bg-light bg-opacity-50"
      rowClassName={(p) => clsx(cantidadDe(p.id) > 0 && 'np-fila-activa')}
      showPagination
    />
  </Card>
);

/** Lista compacta para celular: una fila por producto, sin las columnas de la tabla. */
export const ProductosListaMovil = ({ productos, cantidadDe, onAgregar }) => (
  <div className="np-filas">
    {productos.map((p) => {
      const enVenta = cantidadDe(p.id);
      return (
        <div key={p.id} className={clsx('np-fila', enVenta > 0 && 'activa', estaAgotado(p) && 'agotada')}>
          <ProductoImagen producto={p} className="np-fila-foto border flex-shrink-0" />
          <div className="np-recorte flex-grow-1">
            <div className="fw-semibold text-truncate">{p.nombre}</div>
            <div className="text-muted fs-12 text-truncate">{[p.referencia, p.codigo_barras].filter(Boolean).join(' · ')}</div>
            <div className="d-flex align-items-center gap-2 mt-1">
              <span className="text-primary fw-bold">{formatoCop(p.precio)}</span>
              <span className="fs-12"><Stock producto={p} /></span>
              {enVenta > 0 && <EnVenta cantidad={enVenta} />}
            </div>
          </div>
          <Sumar producto={p} enVenta={enVenta > 0} onAgregar={onAgregar} />
        </div>
      );
    })}
  </div>
);
