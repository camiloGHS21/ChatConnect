import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { iconoCategoria } from '../utils/iconosCategoria';

const Subcategoria = ({ activa, nombre, total, onClick }) => (
  <Button size="sm" variant={activa ? 'primary' : 'outline-secondary'} className="rounded-pill text-nowrap" aria-pressed={activa} onClick={onClick}>
    {nombre} <span className="ms-1 opacity-75">{total}</span>
  </Button>
);

const Categoria = ({ activa, icono, imagen, nombre, total, onClick }) => (
  <button type="button" className="np-categoria" aria-pressed={activa} onClick={onClick} title={nombre}>
    {imagen ? <img src={imagen} alt="" className="np-categoria-imagen" /> : <IconifyIcon icon={icono} className="np-categoria-icono" />}
    <span className="np-categoria-pie">
      <span className="np-categoria-nombre">{nombre}</span>
      <span className="np-categoria-total">{total}</span>
    </span>
  </button>
);

/** Todas las categorías de la empresa y, al elegir una, sus subcategorías. */
const CategoriasBar = ({ catalogo }) => {
  const { categorias, categoria, filtro, productos, elegirCategoria, elegirSubcategoria } = catalogo;
  const subcategorias = categoria?.subcategorias || [];

  return (
    <div className="mb-3">
      <div className="np-categorias" role="group" aria-label="Categorías">
        <Categoria activa={!categoria} icono="mdi:view-grid-outline" nombre="Todos" total={productos.length} onClick={() => elegirCategoria(null)} />
        {categorias.map((c) => (
          <Categoria
            key={c.id}
            activa={categoria?.id === c.id}
            icono={iconoCategoria(c)}
            imagen={c.imagen}
            nombre={c.nombre}
            total={c.total}
            onClick={() => elegirCategoria(c.id)}
          />
        ))}
      </div>
      {subcategorias.length > 0 && (
        <div key={categoria.id} className="np-subcategorias np-aparece" role="group" aria-label={`Subcategorías de ${categoria.nombre}`}>
          <Subcategoria activa={filtro.subcategoriaId === null} nombre="Todas" total={categoria.total} onClick={() => elegirSubcategoria(null)} />
          {subcategorias.map((s) => (
            <Subcategoria key={s.id} activa={filtro.subcategoriaId === s.id} nombre={s.nombre} total={s.total} onClick={() => elegirSubcategoria(s.id)} />
          ))}
        </div>
      )}
    </div>
  );
};

export default CategoriasBar;
