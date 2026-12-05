import { Badge, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';
import { opcionDisponible, stockDisponible } from '../utils/opciones';

const ES_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

const Opcion = ({ activa, disabled, color, children, onClick }) => (
  <Button variant="outline-primary" active={activa} className="np-opcion" aria-pressed={activa} disabled={disabled} onClick={onClick}>
    {color && <span className="np-muestra" style={{ background: color }} />}
    {children}
    {activa && <IconifyIcon icon="mdi:check-circle" className="np-pop" />}
  </Button>
);

const Grupo = ({ titulo, ayuda, obligatorio, children }) => (
  <fieldset className="mb-3">
    <legend className="d-flex align-items-center gap-2 fs-14 fw-semibold mb-2">
      {titulo}
      {obligatorio ? <Badge bg="primary-subtle" text="primary">{ayuda}</Badge> : <span className="text-muted fs-12 fw-normal">{ayuda}</span>}
    </legend>
    <div className="d-flex flex-wrap gap-2">{children}</div>
  </fieldset>
);

const GruposOpciones = ({ producto, seleccion, porCodigo, varianteId, onVariante, onOpcion }) => (
  <div className="np-grupos">
    {porCodigo && (
      <Grupo titulo="Variante" ayuda="Obligatorio" obligatorio>
        {producto.variantes.map((v) => (
          <Opcion key={v.id} activa={varianteId === v.id} disabled={stockDisponible(producto, v) <= 0} onClick={() => onVariante(v.id)}>
            {v.sku || v.referencia || `Variante ${v.id}`} · {formatoCop(v.precio)}
          </Opcion>
        ))}
      </Grupo>
    )}
    {(producto.atributos || []).map((atributo) => (
      <Grupo
        key={atributo.id}
        titulo={atributo.nombre}
        obligatorio={atributo.obligatorio}
        ayuda={atributo.obligatorio ? 'Obligatorio' : atributo.multiple ? 'Opcional · varias' : 'Opcional'}
      >
        {atributo.componentes.map((c) => (
          <Opcion
            key={c.id}
            activa={seleccion.includes(c.id)}
            disabled={!opcionDisponible(producto, seleccion, atributo, c.id)}
            color={ES_COLOR.test(c.valor || '') ? c.valor : null}
            onClick={() => onOpcion(atributo, c.id)}
          >
            {c.nombre}
          </Opcion>
        ))}
      </Grupo>
    ))}
  </div>
);

export default GruposOpciones;
