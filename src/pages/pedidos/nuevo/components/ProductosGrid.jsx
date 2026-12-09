import ProductoTarjeta from './ProductoTarjeta';

const ProductosGrid = ({ productos, venta, movil, onAgregar }) => (
  <div className="np-grid">
    {productos.map((p, indice) => (
      <ProductoTarjeta
        key={p.id}
        producto={p}
        indice={indice}
        enVenta={venta.cantidadDe(p.id)}
        linea={venta.lineaDe(p.id)}
        movil={movil}
        onAgregar={onAgregar}
        onCantidad={venta.fijarCantidad}
      />
    ))}
  </div>
);

export default ProductosGrid;
