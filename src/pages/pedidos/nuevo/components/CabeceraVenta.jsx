import { Link } from 'react-router-dom';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { useAuthContext } from '@/context/useAuthContext';

const iniciales = (nombre) =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((parte) => parte[0].toUpperCase()).join('') || 'U';

/** Franja superior de la pantalla de venta: volver, empresa y usuario que atiende. */
const CabeceraVenta = () => {
  const { user } = useAuthContext();
  const empresa = user?.empresa?.nombre || user?.empresa?.nombre_comercial || 'Mi empresa';
  const usuario = user?.user?.nombre || user?.nombre || 'Usuario';

  return (
    <header className="np-cabecera">
      <Link to="/pedidos" className="btn btn-light np-volver" aria-label="Volver a pedidos" title="Volver a pedidos">
        <IconifyIcon icon="iconamoon:arrow-left-2" className="fs-20" />
      </Link>
      <span className="np-tienda"><IconifyIcon icon="mdi:store" /></span>
      <h1 className="np-cabecera-titulo">
        <span className="fw-bold text-truncate">{empresa}</span>
        <span className="text-muted fw-normal text-nowrap d-none d-sm-inline">· Nuevo pedido</span>
      </h1>
      <div className="np-usuario">
        <span className="np-iniciales" aria-hidden="true">{iniciales(usuario)}</span>
        <span className="d-none d-sm-inline text-truncate">{usuario}</span>
      </div>
    </header>
  );
};

export default CabeceraVenta;
