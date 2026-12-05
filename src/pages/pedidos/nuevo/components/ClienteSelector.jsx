import { useState } from 'react';
import ReactSelect from 'react-select';
import { Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { selectSpanishMessages } from '@/components/form/selectSpanishMessages';
import ModalNuevoCliente from '@/pages/clientes/components/ModalNuevoCliente';
import { normalizar } from '../utils/ventaCalculo';

const CONSUMIDOR_FINAL = { id: null, nombre: 'Consumidor final' };
const PEDIDOS_CLIENTE_FRECUENTE = 3;

const detalle = (c) =>
  [
    c.numero_documento ? `${c.tipo_documento || 'CC'} ${c.numero_documento}` : c.whatsapp,
    c.pedidos_count >= PEDIDOS_CLIENTE_FRECUENTE ? 'Cliente frecuente' : null,
  ].filter(Boolean).join(' · ') || 'Venta sin identificar';

const renderOpcion = (c) => (
  <div className="d-flex align-items-center gap-3">
    <span className="np-avatar bg-primary-subtle text-primary rounded-circle fs-20"><IconifyIcon icon="iconamoon:profile" /></span>
    <span className="np-recorte">
      <span className="d-block fw-semibold text-truncate">{c.nombre}</span>
      <span className="d-block text-muted fs-12 text-truncate">{detalle(c)}</span>
    </span>
  </div>
);

const componentes = {
  DropdownIndicator: () => <IconifyIcon icon="mdi:unfold-more-horizontal" className="text-muted fs-20 me-3" />,
  IndicatorSeparator: null,
};

const ClienteSelector = ({ clientes, setClientes, cliente, onSeleccionar }) => {
  const [mostrarNuevo, setMostrarNuevo] = useState(false);

  const alCrear = (creado) => {
    const nuevo = { ...creado, id: Number(creado.id ?? creado.id_tercero) };
    setClientes((prev) => [nuevo, ...prev.filter((c) => Number(c.id) !== nuevo.id)]);
    onSeleccionar(nuevo);
  };

  return (
    <div>
      <div className="text-muted text-uppercase fw-semibold fs-11 mb-1">Cliente</div>
      <ReactSelect
        classNamePrefix="react-select"
        className="np-cliente"
        aria-label="Cliente del pedido"
        options={[CONSUMIDOR_FINAL, ...clientes]}
        value={cliente || CONSUMIDOR_FINAL}
        onChange={(c) => onSeleccionar(c?.id ? c : null)}
        getOptionValue={(c) => String(c.id)}
        getOptionLabel={(c) => c.nombre}
        formatOptionLabel={renderOpcion}
        filterOption={({ data }, texto) => normalizar([data.nombre, data.numero_documento, data.whatsapp].join(' ')).includes(normalizar(texto))}
        components={componentes}
        noOptionsMessage={() => 'No hay clientes que coincidan'}
        screenReaderStatus={({ count }) => `${count} resultados disponibles`}
        ariaLiveMessages={selectSpanishMessages}
      />
      <div className="d-flex gap-3 mt-2">
        <Button variant="link" size="sm" className="text-decoration-none p-0" onClick={() => setMostrarNuevo(true)}>
          <IconifyIcon icon="mdi:account-plus-outline" className="me-1" />Nuevo cliente
        </Button>
        <Button variant="link" size="sm" className="text-decoration-none p-0" onClick={() => onSeleccionar(null)}>
          <IconifyIcon icon="mdi:account-remove-outline" className="me-1" />Consumidor final
        </Button>
      </div>
      <ModalNuevoCliente show={mostrarNuevo} onHide={() => setMostrarNuevo(false)} onSave={alCrear} />
    </div>
  );
};

export default ClienteSelector;
