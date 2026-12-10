import Skeleton from './Skeleton';

/**
 * Filas de carga para el <tbody> de una tabla que ya muestra su encabezado. `celdas` describe
 * cada columna: un número es el ancho en % de la línea; 'avatar' pinta círculo + dos líneas;
 * 'badge' una pastilla; 'acciones' dos botones redondos. En móvil la tabla se ve como tarjetas.
 */
const Celda = ({ tipo, variante }) => {
  if (tipo === 'avatar') {
    return (
      <div className="d-flex align-items-center gap-2">
        <Skeleton circle width={38} height={38} />
        <div className="flex-grow-1">
          <Skeleton width="70%" height={12} className="mb-2" />
          <Skeleton width="45%" height={10} />
        </div>
      </div>
    );
  }
  if (tipo === 'badge') return <Skeleton width={72} height={22} rounded={11} />;
  if (tipo === 'acciones') {
    return (
      <div className="d-flex justify-content-end gap-1">
        <Skeleton circle width={30} height={30} />
        <Skeleton circle width={30} height={30} />
      </div>
    );
  }
  const ancho = typeof tipo === 'number' ? tipo : 60;
  return <Skeleton width={`${Math.max(30, ancho - variante * 8)}%`} height={12} />;
};

const SkeletonRows = ({ celdas = [60, 70, 50, 40], filas = 5 }) =>
  Array.from({ length: filas }, (_, fila) => (
    <tr key={fila} className="skeleton-row" aria-hidden="true">
      {celdas.map((tipo, columna) => (
        <td key={columna}>
          <Celda tipo={tipo} variante={(fila + columna) % 3} />
        </td>
      ))}
    </tr>
  ));

export default SkeletonRows;
