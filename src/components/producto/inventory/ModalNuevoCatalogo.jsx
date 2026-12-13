import { useState } from 'react';
import { Alert, Button, Form, Modal } from 'react-bootstrap';
import productoService from '@/services/productoService';
import { getProductErrorMessage } from '../productErrorMessage';

/** Crea un tipo de inventario o una unidad de medida. Se monta solo mientras está abierto. */
const ModalNuevoCatalogo = ({ tipo, onCreado, onCerrar }) => {
  const esMedida = tipo === 'medida';
  const titulo = esMedida ? 'Nueva unidad de medida' : 'Nuevo tipo de inventario';
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (!nombre.trim() || guardando) return;
    try {
      setGuardando(true);
      setError('');
      const creado = esMedida
        ? await productoService.crearMedida({ nombre: nombre.trim(), codigo: codigo.trim() })
        : await productoService.crearTipoInventario({ nombre: nombre.trim() });
      onCreado(creado);
      onCerrar();
    } catch (err) {
      setError(getProductErrorMessage(err, 'No se pudo guardar.'));
      setGuardando(false);
    }
  };

  // Sin <form>: este diálogo vive dentro del formulario del producto y no debe enviarlo.
  const alPulsar = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      guardar();
    }
  };

  return (
    <Modal show onHide={onCerrar} centered>
      <Modal.Header closeButton closeLabel="Cerrar">
        <Modal.Title className="fs-16 fw-bold">{titulo}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {error && <Alert variant="danger" className="py-2 fs-12">{error}</Alert>}
        <Form.Group className="mb-3" controlId="catalogo-nombre">
          <Form.Label className="fw-semibold fs-12">Nombre *</Form.Label>
          <Form.Control autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={alPulsar}
            placeholder={esMedida ? 'Ej: Par, Caja, Metro' : 'Ej: Mercancía para la venta'} />
        </Form.Group>
        {esMedida && (
          <Form.Group controlId="catalogo-codigo">
            <Form.Label className="fw-semibold fs-12">Código DIAN</Form.Label>
            <Form.Control value={codigo} onChange={(e) => setCodigo(e.target.value)} onKeyDown={alPulsar} placeholder="Opcional. Ej: PR, BX, MTR" />
          </Form.Group>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
        <Button onClick={guardar} disabled={!nombre.trim() || guardando}>{guardando ? 'Guardando...' : 'Guardar'}</Button>
      </Modal.Footer>
    </Modal>
  );
};

export default ModalNuevoCatalogo;
