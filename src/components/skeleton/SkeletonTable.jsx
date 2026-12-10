import { Table } from 'react-bootstrap';
import Skeleton from './Skeleton';
import SkeletonGroup from './SkeletonGroup';
import SkeletonRows from './SkeletonRows';

/**
 * Tabla completa de carga (encabezado + filas) para pantallas donde todavía no hay tabla real.
 * `columnas`: lista de títulos (texto) o de anchos de encabezado; `celdas`: cómo pintar cada columna.
 */
const SkeletonTable = ({ columnas = 5, filas = 5, celdas, label = 'Cargando datos…' }) => {
  const total = Array.isArray(columnas) ? columnas.length : columnas;
  const cuerpo = celdas || Array.from({ length: total }, (_, i) => (i === 0 ? 70 : 55));
  return (
    <SkeletonGroup label={label} className="table-responsive">
      <Table className="align-middle mb-0" aria-hidden="true">
        <thead className="table-light">
          <tr>
            {Array.from({ length: total }, (_, i) => (
              <th key={i}>
                {Array.isArray(columnas) && typeof columnas[i] === 'string'
                  ? <span className="text-muted fs-12">{columnas[i]}</span>
                  : <Skeleton width={`${50 + ((i * 17) % 35)}%`} height={10} />}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <SkeletonRows celdas={cuerpo} filas={filas} />
        </tbody>
      </Table>
    </SkeletonGroup>
  );
};

export default SkeletonTable;
