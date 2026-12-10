/** Contenedor accesible de un conjunto de skeletons: anuncia "Cargando…" una sola vez. */
const SkeletonGroup = ({ label = 'Cargando…', as: Tag = 'div', className = '', children, ...rest }) => (
  <Tag role="status" aria-busy="true" aria-live="polite" className={className} {...rest}>
    <span className="visually-hidden">{label}</span>
    {children}
  </Tag>
);

export default SkeletonGroup;
