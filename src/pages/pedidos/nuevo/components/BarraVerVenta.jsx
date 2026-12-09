import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { formatoCop } from '../../utils/pedidoFormato';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Barra inferior del catálogo (celular): resumen de la venta y paso a la pantalla de venta. */
const BarraVerVenta = ({ venta, onAbrir }) => {
  const primerNombre = venta.cliente?.nombre?.split(/\s+/)[0];
  return (
    <button type="button" className="np-ver-venta" onClick={onAbrir}>
      <span className="np-ver-venta-cuenta" aria-hidden="true">{venta.unidades}</span>
      <span className="text-start np-recorte">
        <strong className="d-block">Ver venta</strong>
        <span className="d-block fs-12 opacity-75 text-truncate">
          {plural(venta.lineas.length, 'producto', 'productos')}{primerNombre ? ` · ${primerNombre}` : ''}
        </span>
      </span>
      <span className="np-ver-venta-total">
        {formatoCop(venta.totales.total)}
        <IconifyIcon icon="mdi:chevron-right" className="fs-20" />
      </span>
    </button>
  );
};

export default BarraVerVenta;
