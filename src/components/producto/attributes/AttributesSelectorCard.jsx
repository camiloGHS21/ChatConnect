import { Card, Row, Col, Form, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

const AttributesSelectorCard = ({
  allAttributes = [],
  assignedAttributes = [],
  onAssignAttribute,
  onOpenNewAttrModal,
  selectedAttrId,
  setSelectedAttrId,
  loading,
  error,
  onRetry,
  onDelete,
  onEdit,
  detached = [],
}) => {
  const availableAttributes = allAttributes.filter(
    a => !(assignedAttributes || []).some(x => String(x.id_atributo) === String(a.id_atributo))
  );

  const selected = availableAttributes.find(a => String(a.id_atributo) === selectedAttrId);
  const canAssign = Boolean(selected);
  const canReassign = canAssign && detached.some(a => String(a.id_atributo) === selectedAttrId);
  const handleAssign = () => {
    if (!canAssign) return;
    onAssignAttribute(selectedAttrId);
    setSelectedAttrId('');
  };

  return (
    <>
      <div className="d-flex align-items-center justify-content-between mb-3 pb-1">
        <div>
          <h5 className="card-title mb-1 fw-bold text-body fs-15">Atributos del Producto</h5>
          <p className="text-muted fs-14 mb-0">
            Los atributos sirven para cualquier producto. Asocia, edita o elimina desde aquí.
          </p>
        </div>
        <Button
          variant="outline-primary"
          onClick={onOpenNewAttrModal}
          disabled={loading}
          className="fs-13 fw-medium d-flex align-items-center gap-1"
          style={{ borderRadius: '6px' }}
        >
          + Nuevo Atributo
        </Button>
      </div>

      <Card className="border shadow-none mb-4 bg-body rounded-3" style={{ borderColor: 'var(--bs-border-color)' }}>
        <Card.Body className="p-3">
          {error && (
            <div role="alert" className="text-warning mb-2">
              {error} <Button variant="link" size="sm" onClick={onRetry} disabled={loading}>Reintentar</Button>
            </div>
          )}
          <Row className="g-2 align-items-end">
            <Col lg={8} md={7}>
              <Form.Label className="fs-12 fw-semibold text-secondary mb-1">
                Seleccionar Atributo para Asociar al Producto
              </Form.Label>
              <Form.Select
                aria-label="Atributo para asociar al producto"
                value={canAssign ? selectedAttrId : ''}
                disabled={!availableAttributes.length}
                onChange={e => setSelectedAttrId(e.target.value)}
                style={{ borderColor: 'var(--bs-border-color)', borderRadius: '6px', height: '38px' }}
              >
                <option value="">
                  {availableAttributes.length ? '-- Elige un atributo existente --'
                    : loading ? 'Cargando atributos…'
                    : allAttributes.length ? 'Todos los atributos están asociados'
                    : error ? 'Catálogo no disponible' : 'Aún no has creado atributos'}
                </option>
                {availableAttributes.map(a => (
                  <option key={a.id_atributo} value={a.id_atributo}>
                    {a.nombre} {a.genera_variante ? '• Genera Variantes' : ''}
                  </option>
                ))}
              </Form.Select>
            </Col>
            <Col lg={4} md={5} className="d-flex gap-2">
              <Button
                variant="primary"
                className="w-100 fw-medium d-flex align-items-center justify-content-center"
                style={{ height: '38px', borderRadius: '6px' }}
                disabled={!canAssign || loading}
                onClick={handleAssign}
              >
                <IconifyIcon icon="bx:link" className="me-1 fs-16" />
                {canReassign ? 'Volver a asociar' : 'Asociar Atributo'}
              </Button>
            </Col>
          </Row>
          {canReassign && (
            <div role="status" className="mt-2 d-flex gap-1 align-items-center text-success fs-13">
              <IconifyIcon icon="bx:check-circle" className="fs-16 flex-shrink-0" />
              <span>Desasociaste <strong>{selected.nombre}</strong>. Puedes volver a asociarlo con las mismas opciones.</span>
            </div>
          )}
          {allAttributes.length > 0 && (
            <ul className="list-unstyled border-top mt-3 mb-0 pt-2" aria-label="Atributos de la empresa">
              {allAttributes.map(a => (
                <li key={a.id_atributo} className="d-flex align-items-center gap-2 py-1">
                  <span className="fs-13 fw-semibold text-body">{a.nombre}</span>
                  <span className="fs-12 text-muted text-truncate flex-grow-1">
                    {(a.componentes || []).map(c => c.nombre).join(', ') || 'Sin opciones'}
                  </span>
                  <Button variant="outline-secondary" size="sm" className="d-inline-flex align-items-center gap-1 fs-12"
                    disabled={loading} onClick={() => onEdit(a)} aria-label={`Editar atributo ${a.nombre}`}>
                    <IconifyIcon icon="bx:edit" /> Editar
                  </Button>
                  <Button variant="outline-danger" size="sm" className="d-inline-flex align-items-center gap-1 fs-12"
                    disabled={loading} onClick={() => onDelete(a)} aria-label={`Eliminar atributo ${a.nombre}`}>
                    <IconifyIcon icon="bx:trash" /> Eliminar
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card.Body>
      </Card>
    </>
  );
};

export default AttributesSelectorCard;
