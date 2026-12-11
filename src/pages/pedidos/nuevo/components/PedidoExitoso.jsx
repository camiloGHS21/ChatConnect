import { Link } from 'react-router-dom';
import { Button, Modal } from 'react-bootstrap';
import { formatoCop } from '../../utils/pedidoFormato';

const CONFETI = 18;

const titulo = ({ estado, editado }) => {
  if (estado === 'borrador') return editado ? 'Borrador actualizado' : 'Borrador guardado';
  return editado ? 'Pedido actualizado' : '¡Pedido confirmado!';
};

/** Celebración al guardar: número del pedido, total y paso directo a la siguiente venta. */
const PedidoExitoso = ({ pedido, onCerrar }) => (
  <Modal show onHide={onCerrar} centered className="np-modal np-exito" aria-labelledby="np-exito-titulo">
    <Modal.Body className="text-center p-4">
      <div className="np-confeti" aria-hidden="true">
        {Array.from({ length: CONFETI }, (_, i) => <i key={i} style={{ '--i': i, '--espera': `${(i % 6) * 0.08}s` }} />)}
      </div>
      <svg className="np-check" viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="24" />
        <path d="M15 27l8 8 15-17" />
      </svg>
      <h4 id="np-exito-titulo" className="fw-bold mt-3">
        {titulo(pedido)}
      </h4>
      <p className="text-muted mb-1">{pedido.numero}</p>
      <p className="np-total mb-1">{formatoCop(pedido.total)}</p>
      <p className="text-muted fs-12">Llevas {pedido.numeroVenta} en esta sesión. ¡Sigue así!</p>
      <div className="d-flex gap-2 mt-3">
        <Link to="/pedidos" className="btn btn-light flex-fill">Ver pedidos</Link>
        <Button className="flex-fill" autoFocus onClick={onCerrar}>Nuevo pedido</Button>
      </div>
    </Modal.Body>
  </Modal>
);

export default PedidoExitoso;
