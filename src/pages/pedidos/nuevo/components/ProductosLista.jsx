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
          {enVenta > 0 && <Badge key={enVenta} bg="primary-subtle" text="primary" className="np-pop">En venta ×{enVenta}</Badge>}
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
    cell: ({ row: { original: p } }) => (
      <Button
        size="sm"
        variant={cantidadDe(p.id) ? 'primary' : 'soft-primary'}
        className="np-sumar"
        aria-label={`Agregar ${p.nombre}`}
        disabled={estaAgotado(p)}
        onClick={() => onAgregar(p)}
      >
        <IconifyIcon icon="iconamoon:sign-plus-bold" />
      </Button>
    ),
  },
];

/** La misma tabla paginada que usa Productos. */
const ProductosLista = ({ productos, cantidadDe, onAgregar }) => (
  <Card className="overflow-hidden mb-0">
    <ReactTable
      columns={columnas(cantidadDe, onAgregar)}
      data={productos}
      pageSize={FILAS[0]}
      rowsPerPageList={FILAS}
      tableClass="align-middle mb-0"
      theadClass="bg-light bg-opacity-50"
      showPagination
    />
  </Card>
);

export default ProductosLista;
