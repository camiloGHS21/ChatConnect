import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

const OpcionesAtributo = ({ attribute, onAdd, onEdit, onDelete }) => (
  <div className="d-flex flex-wrap align-items-center gap-2">
    {(attribute.componentes || []).map(option => (
      <span key={option.id_atributo_componente} className="d-inline-flex align-items-center gap-1 border rounded px-2 py-1 fs-13">
        {option.nombre}
        <Button variant="link" size="sm" className="p-0 text-muted border-0" onClick={() => onEdit(option)} aria-label={`Editar opción ${option.nombre} de ${attribute.nombre}`}>
          <IconifyIcon icon="bx:edit" className="fs-14" />
        </Button>
        <Button variant="link" size="sm" className="p-0 text-danger border-0" onClick={() => onDelete(option)} aria-label={`Eliminar opción ${option.nombre} de ${attribute.nombre}`}>
          <IconifyIcon icon="bx:trash" className="fs-14" />
        </Button>
      </span>
    ))}
    <Button variant="link" size="sm" className="p-0 fs-12 text-decoration-none" onClick={onAdd} aria-label={`Agregar opción a ${attribute.nombre}`}>
      + Opción
    </Button>
  </div>
);

export default OpcionesAtributo;
