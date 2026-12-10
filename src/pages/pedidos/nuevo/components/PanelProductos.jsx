import { useState } from 'react';
import { Alert, Button, ButtonGroup, Card } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import BuscadorProductos from './BuscadorProductos';
import CategoriasBar from './CategoriasBar';
import ProductosGrid from './ProductosGrid';
import { ProductosLista, ProductosListaMovil } from './ProductosLista';

const POR_PAGINA = 36;
const VISTAS = [
  { id: 'grid', label: 'Cuadrícula', icono: 'iconamoon:category' },
  { id: 'lista', label: 'Lista', icono: 'iconamoon:menu-burger-horizontal' },
];

const Esqueleto = () => (
  <div className="np-grid" role="status" aria-label="Cargando productos">
    {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton np-esqueleto rounded" />)}
  </div>
);

const Resultados = ({ catalogo, venta, movil, onElegir }) => {
  const { visibles, vista } = catalogo;
  const [limite, setLimite] = useState(POR_PAGINA);
  const tabla = vista === 'lista' && !movil;

  if (!visibles.length) {
    return (
      <Card>
        <Card.Body className="np-vacio">
          <IconifyIcon icon="bx:package" />
          <p className="mb-0">Todavía no hay productos aquí.</p>
        </Card.Body>
      </Card>
    );
  }
  if (tabla) return <ProductosLista productos={visibles} cantidadDe={venta.cantidadDe} onAgregar={onElegir} />;
  const pagina = visibles.slice(0, limite);
  return (
    <>
      {vista === 'lista'
        ? <ProductosListaMovil productos={pagina} cantidadDe={venta.cantidadDe} onAgregar={onElegir} />
        : <ProductosGrid productos={pagina} venta={venta} movil={movil} onAgregar={onElegir} />}
      {visibles.length > limite && (
        <div className="text-center mt-3">
          <Button variant="soft-primary" onClick={() => setLimite(limite + POR_PAGINA)}>Ver más productos</Button>
        </div>
      )}
    </>
  );
};

const Resultado = ({ total, className }) => <span className={`text-muted fs-13 ${className}`}>{total} resultados</span>;

const PanelProductos = ({ catalogo, venta, onElegir, movil = false }) => {
  const { productos, visibles, categoria, subcategoria, filtro, vista, setVista, loading, error, cargar } = catalogo;

  return (
    <section className="np-productos" aria-label="Productos">
      {/* Buscador y categorías quedan fijos: solo la lista de productos se desplaza. */}
      <div className="np-fijo">
        <BuscadorProductos movil={movil} productos={productos} loading={loading} onSeleccionar={onElegir} />
        <CategoriasBar catalogo={catalogo} />
        <div className="np-titulo-lista">
          <div className="np-recorte">
            <h2 className="h5 mb-0 fw-semibold text-truncate">{subcategoria?.nombre || categoria?.nombre || 'Todos los productos'}</h2>
            {movil && <Resultado total={visibles.length} className="d-block" />}
          </div>
          <div className="d-flex align-items-center gap-3">
            {!movil && <Resultado total={visibles.length} />}
            <ButtonGroup size="sm" aria-label="Tipo de vista" className="np-vistas">
              {VISTAS.map((v) => (
                <Button key={v.id} variant="outline-primary" active={vista === v.id} aria-pressed={vista === v.id} onClick={() => setVista(v.id)}>
                  <IconifyIcon icon={v.icono} className="me-1" /><span className="np-vista-texto">{v.label}</span>
                </Button>
              ))}
            </ButtonGroup>
          </div>
        </div>
      </div>

      <div className="np-lista">
        {error && (
          <Alert variant="danger" className="d-flex justify-content-between align-items-center">
            {error}
            <Button size="sm" variant="outline-danger" onClick={cargar}>Reintentar</Button>
          </Alert>
        )}
        {loading ? <Esqueleto /> : <Resultados key={`${filtro.categoriaId}-${filtro.subcategoriaId}`} catalogo={catalogo} venta={venta} movil={movil} onElegir={onElegir} />}
      </div>
    </section>
  );
};

export default PanelProductos;
