import { Link } from 'react-router-dom';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { useAuthContext } from '@/context/useAuthContext';

const iniciales = (nombre) =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((parte) => parte[0].toUpperCase()).join('') || 'U';

/** «Laura Méndez Ruiz» → «Laura M.» para la línea corta de la cabecera del celular. */
const nombreCorto = (nombre) => {
  const [primero, segundo] = nombre.split(/\s+/).filter(Boolean);
  return segundo ? `${primero} ${segundo[0]}.` : primero || nombre;
};

/** Franja superior del punto de venta: la tienda (vuelve a pedidos) y quién atiende. */
const CabeceraVenta = ({ movil = false }) => {
  const { user } = useAuthContext();
  const empresa = user?.empresa?.nombre || user?.empresa?.nombre_comercial || 'Mi empresa';
  const usuario = user?.user?.nombre || user?.nombre || 'Usuario';

  return (
    <header className="np-cabecera">
      <Link to="/pedidos" className="np-tienda" aria-label="Volver a pedidos" title="Volver a pedidos">
        <IconifyIcon icon="mdi:store" />
      </Link>
      <div className="np-cabecera-titulo">
        <h1 className="np-empresa">{empresa}</h1>
        <span className="np-cabecera-sub">{movil ? `Nuevo pedido · ${nombreCorto(usuario)}` : 'Nuevo pedido'}</span>
      </div>
      <div className="np-usuario">
        <span className="np-iniciales" aria-hidden="true">{iniciales(usuario)}</span>
        {!movil && <span className="text-truncate">{usuario}</span>}
      </div>
    </header>
  );
};

export default CabeceraVenta;
