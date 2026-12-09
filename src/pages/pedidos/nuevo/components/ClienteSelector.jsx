import ReactSelect from 'react-select';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { selectSpanishMessages } from '@/components/form/selectSpanishMessages';
import { CONSUMIDOR_FINAL, detalleCliente } from '../utils/clientes';
import { normalizar } from '../utils/ventaCalculo';
import ClienteAcciones from './ClienteAcciones';

const renderOpcion = (c) => (
  <div className="d-flex align-items-center gap-3">
    <span className="np-avatar bg-primary-subtle text-primary rounded-circle fs-20"><IconifyIcon icon="iconamoon:profile" /></span>
    <span className="np-recorte">
      <span className="d-block fw-semibold text-truncate">{c.nombre}</span>
      <span className="d-block text-muted fs-12 text-truncate">{detalleCliente(c)}</span>
    </span>
  </div>
);

const componentes = {
  DropdownIndicator: () => <IconifyIcon icon="mdi:unfold-more-horizontal" className="text-muted fs-20 me-3" />,
  IndicatorSeparator: null,
};

/** Selector de cliente del panel de venta de escritorio. */
const ClienteSelector = ({ clientes, setClientes, cliente, onSeleccionar }) => (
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
    <ClienteAcciones setClientes={setClientes} onSeleccionar={onSeleccionar} />
  </div>
);

export default ClienteSelector;
