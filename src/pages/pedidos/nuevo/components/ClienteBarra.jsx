import IconifyIcon from '@/components/wrappers/IconifyIcon';

/** Franja de la pantalla de catálogo (celular): muestra el cliente de la venta y abre su selección. */
const ClienteBarra = ({ cliente, onAbrir }) => (
  <button type="button" className="np-cliente-barra" onClick={onAbrir} aria-label="Cambiar el cliente del pedido">
    <IconifyIcon icon="iconamoon:profile" className="fs-18 flex-shrink-0" />
    <span className="text-truncate">
      Cliente: <strong>{cliente?.nombre || 'Consumidor final'}</strong>
    </span>
    <IconifyIcon icon="mdi:chevron-down" className="ms-auto fs-20 flex-shrink-0" />
  </button>
);

export default ClienteBarra;
