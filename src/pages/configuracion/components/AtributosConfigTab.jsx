import { useState } from 'react';
import { Card, Table, Button, Form, Badge, InputGroup, Alert } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import DeleteConfirmationModal from '@/components/DeleteConfirmationModal';
import ModalNuevoAtributo from '@/components/producto/attributes/ModalNuevoAtributo';
import ModalEditarAtributo from '@/components/producto/attributes/ModalEditarAtributo';
import ModalComponente from '@/components/producto/attributes/ModalComponente';
import OpcionesAtributo from './OpcionesAtributo';
import useAtributosConfig from './useAtributosConfig';

/** Atributos de la empresa (talla, color…): crear, editar y eliminar, con sus opciones. */
const AtributosConfigTab = ({ atributos = [], onChange }) => {
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState(null);
  const [component, setComponent] = useState(null);
  const config = useAtributosConfig(atributos, onChange);

  const filtered = atributos.filter(a => (a.nombre || '').toLowerCase().includes(search.toLowerCase()));

  return (
    <Card className="border-0 shadow-sm rounded-3">
      <Card.Header className="bg-transparent border-bottom py-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div>
          <h5 className="card-title mb-0 fw-bold text-dark d-flex align-items-center">
            <IconifyIcon icon="bx:customize" className="me-2 text-primary fs-20" />
            Configuración de Atributos
          </h5>
          <small className="text-muted">Sirven para cualquier producto. No se eliminan si aún tienen unidades.</small>
        </div>
        <div className="d-flex align-items-center gap-2">
          <InputGroup size="sm" style={{ width: 220 }}>
            <InputGroup.Text className="bg-light text-muted border-end-0"><IconifyIcon icon="bx:search" /></InputGroup.Text>
            <Form.Control placeholder="Buscar atributo..." className="border-start-0 ps-0" value={search} onChange={e => setSearch(e.target.value)} />
          </InputGroup>
          <Button variant="primary" size="sm" onClick={() => setShowCreate(true)}>
            <IconifyIcon icon="bx:plus" className="me-1" />Nuevo Atributo
          </Button>
        </div>
      </Card.Header>

      <Card.Body className="p-0">
        {config.error && (
          <Alert variant="warning" dismissible onClose={config.clearError} className="py-2 fs-13 m-3">{config.error}</Alert>
        )}
        <div className="table-responsive">
          <Table hover className="align-middle mb-0">
            <thead className="table-light">
              <tr className="fs-12 text-muted">
                <th className="ps-3" style={{ width: 200 }}>Atributo</th>
                <th>Opciones</th>
                <th style={{ width: 110 }} className="text-center">Productos</th>
                <th style={{ width: 100 }} className="text-end pe-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={4} className="text-center py-4 text-muted fs-13">No se encontraron atributos</td></tr>
              ) : (
                filtered.map(attr => (
                  <tr key={attr.id}>
                    <td className="ps-3 fw-semibold text-dark fs-14">{attr.nombre}</td>
                    <td>
                      <OpcionesAtributo
                        attribute={attr}
                        onAdd={() => setComponent({ attr, initialData: null })}
                        onEdit={initialData => setComponent({ attr, initialData })}
                        onDelete={option => config.askDeleteOption(attr, option)}
                      />
                    </td>
                    <td className="text-center">
                      <Badge bg={attr.total_productos > 0 ? 'info-subtle' : 'secondary-subtle'} className={`text-${attr.total_productos > 0 ? 'info' : 'muted'} px-2 py-1`}>
                        {attr.total_productos || 0} prod.
                      </Badge>
                    </td>
                    <td className="text-end pe-3">
                      <div className="d-inline-flex gap-1">
                        <Button variant="outline-primary" size="sm" className="py-1 px-2 fs-12" onClick={() => setEditing(attr)} aria-label={`Editar atributo ${attr.nombre}`}>
                          <IconifyIcon icon="bx:edit-alt" className="fs-14" />
                        </Button>
                        <Button variant="outline-danger" size="sm" className="py-1 px-2 fs-12" onClick={() => config.askDelete(attr)} aria-label={`Eliminar atributo ${attr.nombre}`}>
                          <IconifyIcon icon="bx:trash" className="fs-14" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </div>
      </Card.Body>

      {config.deletion && <DeleteConfirmationModal {...config.deletion} />}
      {editing && <ModalEditarAtributo attribute={editing} onHide={() => setEditing(null)} onSave={config.rename} />}
      <ModalNuevoAtributo show={showCreate} onHide={() => setShowCreate(false)} onSave={config.add} existingAttributes={atributos} />
      <ModalComponente
        show={Boolean(component)}
        attribute={component?.attr}
        initialData={component?.initialData}
        onHide={() => setComponent(null)}
        onSave={config.saveOption}
      />
    </Card>
  );
};

export default AtributosConfigTab;
