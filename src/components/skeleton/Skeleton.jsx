/**
 * Bloque base de carga con brillo animado (shimmer). Es decorativo: el contenedor que lo usa
 * (SkeletonGroup) es quien avisa a los lectores de pantalla que está cargando.
 *
 * Props: width/height (número en px o texto CSS), circle, rounded (radio en px o CSS), className.
 */
const unidad = (valor) => (typeof valor === 'number' ? `${valor}px` : valor);

const Skeleton = ({ width = '100%', height = 14, circle = false, rounded, className = '', style }) => (
  <span
    aria-hidden="true"
    className={`skeleton ${className}`.trim()}
    style={{
      width: unidad(width),
      height: unidad(height),
      borderRadius: circle ? '50%' : unidad(rounded),
      ...style,
    }}
  />
);

export default Skeleton;
