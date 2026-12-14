import { Button } from 'react-bootstrap';

const SelectorAtributoStock = ({ seleccion }) => (
  <div className="mb-3">
    <h6 className="fs-13 fw-semibold mb-2">Atributos de este producto</h6>
    {seleccion.atributos.map(atributo => (
      <fieldset key={atributo.id} className="mb-2">
        <legend className="fs-12 text-muted mb-1">
          {atributo.nombre}{atributo.genera_variante !== false && ' *'}
        </legend>
        <div className="d-flex flex-wrap align-items-center gap-2">
          {atributo.componentes.map(c => {
            const activo = seleccion.elegidos[atributo.id] === c.id;
            return atributo.genera_variante === false
              ? <span key={c.id} className="badge bg-light text-body">{c.nombre}</span>
              : <Button key={c.id} size="sm" className="px-3" variant={activo ? 'primary' : 'outline-secondary'}
                  aria-pressed={activo} onClick={() => seleccion.elegir(atributo.id, c.id)}>
                  {c.nombre}
                </Button>;
          })}
          {!atributo.componentes.length && (
            <span className="text-muted fs-12">Configura las opciones desde la edición del producto.</span>
          )}
        </div>
      </fieldset>
    ))}
  </div>
);

export default SelectorAtributoStock;
