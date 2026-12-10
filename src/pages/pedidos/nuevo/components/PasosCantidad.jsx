import { useState } from 'react';
import clsx from 'clsx';
import { Button, ButtonGroup } from 'react-bootstrap';

/**
 * Control de cantidad (− n +) que comparten el carrito, las tarjetas del celular y la ventana de opciones.
 * El número se puede escribir (5, 55…): se aplica al salir del campo o con Enter.
 */
const PasosCantidad = ({ valor, onCambiar, minimo = 0, maximo = Infinity, grupo, menos, mas, size = 'sm', className }) => {
  const [borrador, setBorrador] = useState(null);

  const confirmar = () => {
    if (borrador === null) return;
    const escrito = Number.parseInt(borrador, 10);
    setBorrador(null);
    if (Number.isNaN(escrito)) return;
    const final = Math.min(Math.max(escrito, minimo), maximo);
    if (final !== valor) onCambiar(final);
  };

  return (
    <ButtonGroup size={size} aria-label={grupo} className={clsx('np-pasos', className)}>
      <Button variant="light" aria-label={menos} disabled={valor <= minimo} onClick={() => onCambiar(valor - 1)}>−</Button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={5}
        autoComplete="off"
        className="btn btn-light fw-bold np-pasos-valor"
        aria-label={grupo}
        value={borrador ?? valor}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setBorrador(e.target.value.replace(/\D/g, ''))}
        onBlur={confirmar}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          e.currentTarget.blur();
        }}
      />
      <Button variant="light" aria-label={mas} disabled={valor >= maximo} onClick={() => onCambiar(valor + 1)}>+</Button>
    </ButtonGroup>
  );
};

export default PasosCantidad;
