import { useState } from 'react';
import { Button, Form, Offcanvas } from 'react-bootstrap';
import clsx from 'clsx';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { CONSUMIDOR_FINAL, detalleCliente } from '../utils/clientes';
import { normalizar } from '../utils/ventaCalculo';

const MAXIMO = 60;

/** Hoja inferior (celular) para buscar y elegir el cliente de la venta. */
const ClienteHoja = ({ clientes, cliente, onSeleccionar, onCerrar }) => {
  const [texto, setTexto] = useState('');
  const buscado = normalizar(texto);
  const opciones = [CONSUMIDOR_FINAL, ...clientes]
    .filter((c) => !c.id || normalizar([c.nombre, c.numero_documento, c.whatsapp].join(' ')).includes(buscado))
    .slice(0, MAXIMO);
  const actual = cliente?.id ?? null;

  const elegir = (c) => {
    onSeleccionar(c.id ? c : null);
    onCerrar();
  };

  return (
    <Offcanvas show placement="bottom" onHide={onCerrar} className="np-hoja" aria-label="Elegir cliente">
      <Offcanvas.Header closeButton closeLabel="Cerrar">
        <Offcanvas.Title as="h5">Cliente del pedido</Offcanvas.Title>
      </Offcanvas.Header>
      <Offcanvas.Body>
        <Form.Control type="search" placeholder="Buscar por nombre, documento o WhatsApp" aria-label="Buscar cliente" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div className="np-hoja-lista" role="listbox" aria-label="Clientes">
          {opciones.map((c) => (
            <Button key={c.id ?? 'final'} variant="light" role="option" aria-selected={(c.id ?? null) === actual} className={clsx('np-hoja-opcion', (c.id ?? null) === actual && 'activa')} onClick={() => elegir(c)}>
              <span className="np-avatar bg-primary-subtle text-primary rounded-circle fs-20"><IconifyIcon icon="iconamoon:profile" /></span>
              <span className="np-recorte text-start flex-grow-1">
                <span className="d-block fw-semibold text-truncate">{c.nombre}</span>
                <span className="d-block text-muted fs-12 text-truncate">{detalleCliente(c)}</span>
              </span>
              {(c.id ?? null) === actual && <IconifyIcon icon="mdi:check-circle" className="text-primary fs-20" />}
            </Button>
          ))}
          {opciones.length === 1 && texto && <p className="text-muted text-center my-3 mb-0">No hay clientes que coincidan</p>}
        </div>
      </Offcanvas.Body>
    </Offcanvas>
  );
};

export default ClienteHoja;
