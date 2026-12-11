import { useSearchParams } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';

/** Aviso de que la venta es la edición de un pedido existente, con salida para volver a una venta nueva. */
const BannerEdicion = ({ venta }) => {
  const [, setParams] = useSearchParams();
  if (!venta.editando) return null;
  const salir = () => {
    venta.salirEdicion();
    setParams({}, { replace: true });
  };
  return (
    <div className="np-edicion d-flex align-items-center justify-content-between gap-2 px-3 py-2 fs-13">
      <span className="text-truncate">
        <IconifyIcon icon="iconamoon:edit" className="me-1" />
        Editando {venta.editando.numero} · {venta.editando.estado === 'borrador' ? 'Borrador' : 'Confirmado'}
      </span>
      <Button variant="link" size="sm" className="p-0 text-nowrap text-decoration-none" onClick={salir}>Salir</Button>
    </div>
  );
};

export default BannerEdicion;
