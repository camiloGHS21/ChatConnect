import { useState, useEffect } from 'react';
import { Modal, Button, Form, Alert, Spinner } from 'react-bootstrap';
import bodegaService from '@/services/bodegaService';

const ModalBodega = ({ show, onHide, bodega, onSaved }) => {
  const editando = Boolean(bodega?.id_bodega);
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [esPrincipal, setEsPrincipal] = useState(false);
  const [estado, setEstado] = useState('activo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (show) {
      setNombre(bodega?.nombre || '');
      setCodigo(bodega?.codigo || '');
      setDescripcion(bodega?.descripcion || '');
      setEsPrincipal(Boolean(bodega?.es_principal));
      setEstado(bodega?.estado || 'activo');
      setError('');
    }
  }, [show, bodega]);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!nombre.trim()) {
      setError('El nombre de la bodega es obligatorio.');
      return;
    }

    try {
      setLoading(true);
      const payload = {
        nombre: nombre.trim(),
        codigo: codigo.trim() || undefined,
        descripcion: descripcion.trim() || undefined,
        es_principal: esPrincipal,
        ...(editando ? { estado } : {}),
      };
      if (editando) {
        await bodegaService.actualizarBodega(bodega.id_bodega, payload);
      } else {
        await bodegaService.crearBodega(payload);
      }
      if (onSaved) onSaved();
      onHide();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'No se pudo guardar la bodega.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal show={show} onHide={onHide} centered backdrop="static">
      <Form onSubmit={handleSave}>
        <Modal.Header closeButton closeLabel="Cerrar" className="py-2 px-3">
          <Modal.Title className="fs-15 fw-semibold">
            {editando ? 'Editar Bodega' : 'Nueva Bodega'}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3">
          {error && <Alert variant="danger" className="py-2 fs-12 mb-3">{error}</Alert>}

          <Form.Group className="mb-3" controlId="bodega-nombre">
            <Form.Label className="fs-12 fw-medium mb-1">Nombre *</Form.Label>
            <Form.Control
              type="text"
              placeholder="Ej: Bodega Norte, Punto de Venta…"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
            />
          </Form.Group>

          <Form.Group className="mb-3" controlId="bodega-codigo">
            <Form.Label className="fs-12 fw-medium mb-1">Código (opcional)</Form.Label>
            <Form.Control
              type="text"
              placeholder="Se genera automáticamente si lo dejas vacío"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            />
          </Form.Group>

          <Form.Group className="mb-3" controlId="bodega-descripcion">
            <Form.Label className="fs-12 fw-medium mb-1">Descripción / Ubicación</Form.Label>
            <Form.Control
              type="text"
              placeholder="Ej: Calle 10 #20-30, segundo piso"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
            />
          </Form.Group>

          {editando && (
            <Form.Group className="mb-3" controlId="bodega-estado">
              <Form.Label className="fs-12 fw-medium mb-1">Estado</Form.Label>
              <Form.Select
                value={estado}
                onChange={(e) => setEstado(e.target.value)}
                disabled={Boolean(bodega?.es_principal)}
              >
                <option value="activo">Activa</option>
                <option value="inactivo">Inactiva</option>
              </Form.Select>
            </Form.Group>
          )}

          <Form.Check
            type="switch"
            id="bodega-principal"
            label="Usar como bodega principal por defecto"
            checked={esPrincipal}
            onChange={(e) => setEsPrincipal(e.target.checked)}
            disabled={editando && Boolean(bodega?.es_principal)}
          />
        </Modal.Body>
        <Modal.Footer className="py-2 px-3">
          <Button variant="outline-secondary" size="sm" onClick={onHide} disabled={loading}>
            Cancelar
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={loading}>
            {loading && <Spinner size="sm" animation="border" className="me-1" />}
            Guardar
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default ModalBodega;
