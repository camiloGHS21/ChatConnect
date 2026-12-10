import Skeleton from './Skeleton';
import SkeletonGroup from './SkeletonGroup';

/** Párrafo de carga: `lineas` renglones, el último más corto. Sirve para modales y tarjetas. */
const SkeletonLines = ({ lineas = 3, label = 'Cargando…', className = '' }) => (
  <SkeletonGroup label={label} className={className}>
    {Array.from({ length: lineas }, (_, i) => (
      <Skeleton key={i} width={i === lineas - 1 ? '55%' : '100%'} height={12} className="d-block mb-2" />
    ))}
  </SkeletonGroup>
);

export default SkeletonLines;
