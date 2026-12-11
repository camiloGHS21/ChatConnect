import { useState } from 'react';
import { Button, Form, Modal, Spinner } from 'react-bootstrap';
import { formatoCop } from '../../utils/pedidoFormato';

/** Confirmación del pedido: modalidad de entrega y total. Se monta solo mientras está abierto. */
const ModalCobro = ({ cliente, inicial, editando, total, guardando, onConfirmar, onCerrar }) => {
  const [tipoEntrega, setTipoEntrega] = useState(inicial?.tipoEntrega || 'tienda');
  const [direccion, setDireccion] = useState(inicial?.direccion || cliente?.direccion || '');
  const falta = tipoEntrega === 'domicilio' && !direccion.trim();

  const enviar = async (e) => {
    e.preventDefault();
    if (falta) return;
    if (await onConfirmar({ estado: 'confirmado', tipoEntrega, direccion })) onCerrar();
  };

  return (
    <Modal show onHide={onCerrar} centered className="np-modal">
      <Form onSubmit={enviar}>
        <Modal.Header closeButton closeLabel="Cerrar">
          <Modal.Title as="h5">{editando ? 'Guardar cambios del pedido' : 'Confirmar pedido'}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-2">Cliente: <strong>{cliente?.nombre || 'Consumidor final'}</strong></p>
          <Form.Check inline type="radio" id="entrega-tienda" name="entrega" label="Retiro en tienda" checked={tipoEntrega === 'tienda'} onChange={() => setTipoEntrega('tienda')} />
          <Form.Check inline type="radio" id="entrega-domicilio" name="entrega" label="Envío a domicilio" checked={tipoEntrega === 'domicilio'} onChange={() => setTipoEntrega('domicilio')} />
          {tipoEntrega === 'domicilio' && (
            <Form.Control className="mt-2" aria-label="Dirección de entrega" placeholder="Dirección de entrega" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
          )}
          <div className="d-flex justify-content-between align-items-center mt-3">
            <span className="fw-semibold">Total a pagar</span>
            <span className="np-total">{formatoCop(total)}</span>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
          <Button type="submit" autoFocus disabled={falta || guardando}>
            {guardando && <Spinner animation="border" size="sm" className="me-1" />}
            {editando ? 'Guardar cambios' : 'Confirmar pedido'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default ModalCobro;
