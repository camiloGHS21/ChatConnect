import { useState } from 'react';
import { Alert, Button, ButtonGroup, Card } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import BuscadorProductos from './BuscadorProductos';
import CategoriasBar from './CategoriasBar';
import ProductosGrid from './ProductosGrid';
import ProductosLista from './ProductosLista';

const POR_PAGINA = 36;
const VISTAS = [
  { id: 'grid', label: 'Cuadrícula', icono: 'iconamoon:category' },
  { id: 'lista', label: 'Lista', icono: 'iconamoon:menu-burger-horizontal' },
];

const Esqueleto = () => (
  <div className="np-grid" role="status" aria-label="Cargando productos">
    {Array.from({ length: 8 }, (_, i) => <div key={i} className="np-esqueleto rounded" />)}
  </div>
);

const Resultados = ({ catalogo, venta, onElegir }) => {
  const { visibles, vista } = catalogo;
  const [limite, setLimite] = useState(POR_PAGINA);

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
  if (vista === 'lista') return <ProductosLista productos={visibles} cantidadDe={venta.cantidadDe} onAgregar={onElegir} />;
  return (
    <>
      <ProductosGrid productos={visibles.slice(0, limite)} cantidadDe={venta.cantidadDe} onAgregar={onElegir} />
      {visibles.length > limite && (
        <div className="text-center mt-3">
          <Button variant="soft-primary" onClick={() => setLimite(limite + POR_PAGINA)}>Ver más productos</Button>
        </div>
      )}
    </>
  );
};

const PanelProductos = ({ catalogo, venta, onElegir }) => {
  const { productos, visibles, categoria, subcategoria, filtro, vista, setVista, loading, error, cargar } = catalogo;

  return (
    <div className="np-productos">
      {/* Buscador y categorías quedan fijos: solo la lista de productos se desplaza. */}
      <div className="np-fijo">
        <Card className="np-buscador-tarjeta">
          <Card.Body>
            <BuscadorProductos productos={productos} loading={loading} onSeleccionar={onElegir} />
          </Card.Body>
        </Card>
        <CategoriasBar catalogo={catalogo} />
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 np-titulo-lista">
          <h2 className="h5 mb-0 fw-semibold">{subcategoria?.nombre || categoria?.nombre || 'Todos los productos'}</h2>
          <div className="d-flex align-items-center gap-3">
            <span className="text-muted fs-13">{visibles.length} resultados</span>
            <ButtonGroup size="sm" aria-label="Tipo de vista">
              {VISTAS.map((v) => (
                <Button key={v.id} variant="outline-primary" active={vista === v.id} aria-pressed={vista === v.id} onClick={() => setVista(v.id)}>
                  <IconifyIcon icon={v.icono} className="me-1" />{v.label}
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
        {loading ? <Esqueleto /> : <Resultados key={`${filtro.categoriaId}-${filtro.subcategoriaId}`} catalogo={catalogo} venta={venta} onElegir={onElegir} />}
      </div>
    </div>
  );
};

export default PanelProductos;
