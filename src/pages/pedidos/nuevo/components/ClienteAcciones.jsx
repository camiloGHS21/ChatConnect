import { useState } from 'react';
import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import ModalNuevoCliente from '@/pages/clientes/components/ModalNuevoCliente';
import { clienteCreado } from '../utils/clientes';

/** «Nuevo cliente» y «Consumidor final»: los dos atajos que acompañan al selector de cliente. */
const ClienteAcciones = ({ setClientes, onSeleccionar, className = 'mt-2' }) => {
  const [mostrarNuevo, setMostrarNuevo] = useState(false);

  const alCrear = (creado) => {
    const nuevo = clienteCreado(creado);
    setClientes((prev) => [nuevo, ...prev.filter((c) => Number(c.id) !== nuevo.id)]);
    onSeleccionar(nuevo);
  };

  return (
    <div className={`d-flex gap-3 ${className}`}>
      <Button variant="link" size="sm" className="text-decoration-none p-0" onClick={() => setMostrarNuevo(true)}>
        <IconifyIcon icon="mdi:account-plus-outline" className="me-1" />Nuevo cliente
      </Button>
      <Button variant="link" size="sm" className="text-decoration-none p-0" onClick={() => onSeleccionar(null)}>
        <IconifyIcon icon="mdi:account-remove-outline" className="me-1" />Consumidor final
      </Button>
      <ModalNuevoCliente show={mostrarNuevo} onHide={() => setMostrarNuevo(false)} onSave={alCrear} />
    </div>
  );
};

export default ClienteAcciones;
