import Skeleton from './Skeleton';

/** Valor de una tarjeta de resumen: skeleton mientras carga y aparición suave cuando llega el dato. */
const KpiValue = ({ loading = false, children }) =>
  loading
    ? <Skeleton width={56} height={22} className="d-block" />
    : <span className="kpi-value">{children}</span>;

export default KpiValue;
