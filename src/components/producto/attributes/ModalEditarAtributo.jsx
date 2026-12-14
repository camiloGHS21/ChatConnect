import { useState } from 'react';
import { Modal, Form, Button, Alert } from 'react-bootstrap';
import productoService from '@/services/productoService';
import { getProductErrorMessage } from '../productErrorMessage';

/** Cambia el nombre de un atributo; el cambio aplica a todos los productos que lo usan. */
const ModalEditarAtributo = ({ attribute, onHide, onSave }) => {
  const [nombre, setNombre] = useState(attribute.nombre);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSave = async () => {
    const name = nombre.trim();
    if (!name) return;
    setError('');
    setLoading(true);
    try {
      await productoService.editarAtributo(attribute.id_atributo, { nombre: name });
      onSave(attribute.id_atributo, name);
      onHide();
    } catch (err) {
      setError(getProductErrorMessage(err, 'No se pudo cambiar el nombre.'));
      setLoading(false);
    }
  };

  return (
    <Modal show onHide={onHide} centered>
      <Modal.Header closeButton closeLabel="Cerrar">
        <Modal.Title className="fs-16 fw-bold">Editar atributo</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {error && <Alert variant="danger" className="py-2 fs-12 mb-3">{error}</Alert>}
        <Form.Group controlId="atributo-editar-nombre">
          <Form.Label className="fw-semibold fs-12">Nombre del Atributo *</Form.Label>
          <Form.Control type="text" maxLength={100} value={nombre} onChange={e => setNombre(e.target.value)} />
          <Form.Text>El cambio se verá en todos los productos que usan este atributo.</Form.Text>
        </Form.Group>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide} disabled={loading}>Cancelar</Button>
        <Button variant="primary" onClick={handleSave} disabled={!nombre.trim() || loading}>
          {loading ? 'Guardando...' : 'Guardar Cambios'}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default ModalEditarAtributo;
