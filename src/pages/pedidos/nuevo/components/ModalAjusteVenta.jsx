import { useState } from 'react';
import { Button, Form, InputGroup, Modal } from 'react-bootstrap';

/** Diálogo para el descuento general (%) o la nota del pedido. Se monta solo mientras está abierto. */
const ModalAjusteVenta = ({ tipo, valorInicial, onGuardar, onCerrar }) => {
  const [valor, setValor] = useState(String(valorInicial || ''));
  const esDescuento = tipo === 'descuento';
  const numero = Number(valor || 0);
  const invalido = esDescuento && !(numero >= 0 && numero <= 100);

  const enviar = (e) => {
    e.preventDefault();
    if (invalido) return;
    onGuardar(esDescuento ? numero : valor.trim());
    onCerrar();
  };

  return (
    <Modal show onHide={onCerrar} centered className="np-modal">
      <Form onSubmit={enviar} noValidate>
        <Modal.Header closeButton closeLabel="Cerrar">
          <Modal.Title as="h5">{esDescuento ? 'Descuento del pedido' : 'Nota del pedido'}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {esDescuento ? (
            <InputGroup hasValidation>
              <Form.Control autoFocus type="number" min="0" max="100" step="any" aria-label="Porcentaje de descuento" value={valor} isInvalid={invalido} onChange={(e) => setValor(e.target.value)} />
              <InputGroup.Text>%</InputGroup.Text>
              <Form.Control.Feedback type="invalid">Escribe un valor entre 0 y 100.</Form.Control.Feedback>
            </InputGroup>
          ) : (
            <Form.Control autoFocus as="textarea" rows={3} maxLength={500} aria-label="Nota" value={valor} onChange={(e) => setValor(e.target.value)} />
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={invalido}>Aplicar</Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default ModalAjusteVenta;
