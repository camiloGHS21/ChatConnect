import { Button, Modal } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

/** Pide confirmación antes de quitar productos de la venta. Se monta solo mientras está abierto. */
const ConfirmarEliminar = ({ titulo, mensaje, accion = 'Eliminar', onConfirmar, onCerrar }) => (
  <Modal show onHide={onCerrar} centered size="sm" className="np-modal" aria-labelledby="np-eliminar-titulo">
    <Modal.Body className="text-center p-4">
      <span className="np-eliminar-icono"><IconifyIcon icon="iconamoon:trash" className="fs-24" /></span>
      <h5 id="np-eliminar-titulo" className="fw-bold mt-3 mb-1">{titulo}</h5>
      <p className="text-muted mb-3">{mensaje}</p>
      <div className="d-flex gap-2">
        <Button variant="light" className="flex-fill" onClick={onCerrar}>Cancelar</Button>
        <Button variant="danger" className="flex-fill" autoFocus onClick={() => { onConfirmar(); onCerrar(); }}>{accion}</Button>
      </div>
    </Modal.Body>
  </Modal>
);

export default ConfirmarEliminar;
