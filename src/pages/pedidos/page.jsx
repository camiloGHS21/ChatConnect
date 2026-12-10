import { Link } from 'react-router-dom';
import PageBreadcrumb from '@/components/layout/PageBreadcrumb';
import PageMetaData from '@/components/PageTitle';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import PedidosKpiCards from './components/PedidosKpiCards';
import PedidosTable from './components/PedidosTable';
import PedidoDetailModal from './components/PedidoDetailModal';
import usePedidos, { REFRESCO_PEDIDOS_MS } from './usePedidos';

const PedidosPage = () => {
  const {
    statusFilter,
    setStatusFilter,
    searchTerm,
    setSearchTerm,
    selectedOrder,
    showDetailModal,
    setShowDetailModal,
    filteredOrders,
    loading,
    totalPendientes,
    totalPreparacion,
    totalDespachados,
    totalEntregados,
    handleOpenDetail,
    handleUpdateStatus,
    handleNotificarDespachoChat,
    handleNavigateChat,
    handleExport,
    ultimaActualizacion,
  } = usePedidos();

  return (
    <>
      <PageMetaData title="Pedidos WhatsApp - ChatConnect" />
      <PageBreadcrumb title="Gestión de Pedidos" subName="Órdenes WhatsApp Meta Cloud API" />

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <p className="text-muted fs-12 mb-0" data-testid="pedidos-actualizacion">
          Se actualiza solo cada {REFRESCO_PEDIDOS_MS / 1000} s
          {ultimaActualizacion ? ` · última actualización ${new Date(ultimaActualizacion).toLocaleTimeString('es-CO')}` : ''}
        </p>
        <Link to="/pedidos/nuevo" className="btn btn-primary">
          <IconifyIcon icon="iconamoon:sign-plus-bold" className="me-1" />Nuevo pedido
        </Link>
      </div>

      <PedidosKpiCards
        loading={loading}
        totalPendientes={totalPendientes}
        totalPreparacion={totalPreparacion}
        totalDespachados={totalDespachados}
        totalEntregados={totalEntregados}
      />

      <PedidosTable
        orders={filteredOrders}
        loading={loading}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        onOpenDetail={handleOpenDetail}
        onUpdateStatus={handleUpdateStatus}
        onNotificarDespacho={handleNotificarDespachoChat}
        onNavigateChat={handleNavigateChat}
        onExport={handleExport}
      />

      <PedidoDetailModal
        show={showDetailModal}
        onHide={() => setShowDetailModal(false)}
        order={selectedOrder}
        onUpdateStatus={handleUpdateStatus}
        onNotificarDespacho={handleNotificarDespachoChat}
        onExport={handleExport}
      />
    </>
  );
};

export default PedidosPage;
