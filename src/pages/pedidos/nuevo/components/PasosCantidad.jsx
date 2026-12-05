import { Button, ButtonGroup } from 'react-bootstrap';

/** Control de cantidad (− n +) que comparten el carrito y la ventana de opciones. */
const PasosCantidad = ({ valor, onCambiar, minimo = 0, maximo = Infinity, grupo, menos, mas, size = 'sm' }) => (
  <ButtonGroup size={size} aria-label={grupo} className="np-pasos">
    <Button variant="light" aria-label={menos} disabled={valor <= minimo} onClick={() => onCambiar(valor - 1)}>−</Button>
    <span className="btn btn-light fw-bold">{valor}</span>
    <Button variant="light" aria-label={mas} disabled={valor >= maximo} onClick={() => onCambiar(valor + 1)}>+</Button>
  </ButtonGroup>
);

export default PasosCantidad;
