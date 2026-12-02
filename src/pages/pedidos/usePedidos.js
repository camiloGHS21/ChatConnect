import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { pedidoService } from '@/services/pedidoService';
import { useNotificationContext } from '@/context/useNotificationContext';
import { useAuthContext } from '@/context/useAuthContext';
import empresaService from '@/services/empresaService';
import { exportPedidoToPdf } from './utils/pedidoPdf';
import { exportPedidoToExcel } from './utils/pedidoExcel';

/**
 * Hook personalizado para la gestión y orquestación del módulo de pedidos.
 * Conectado en tiempo real a PostgreSQL a través de la API NestJS /pedido.
 */
/** RF-21: el tablero se actualiza solo con esta frecuencia mientras la pestaña está visible. */
export const REFRESCO_PEDIDOS_MS = 15000;

export const usePedidos = () => {
  const navigate = useNavigate();
  const { showNotification } = useNotificationContext();
  const { user: session } = useAuthContext();
  const empresaId = Number(session?.user?.empresa_id || session?.empresa?.id || 1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({
    totalOrders: 0,
    totalVentas: 0,
    totalEnCurso: 0,
    totalEntregados: 0,
  });

  const [ultimaActualizacion, setUltimaActualizacion] = useState(null);
  const refrescando = useRef(false);

  const cargarDatos = useCallback(async () => {
    try {
      setLoading(true);
      const [listaPedidos, metricas] = await Promise.all([
        pedidoService.getPedidos(),
        pedidoService.getKpis(),
      ]);
      setOrders(listaPedidos || []);
      if (metricas) setKpis(metricas);
      setUltimaActualizacion(new Date().toISOString());
    } catch (err) {
      console.error('Error al cargar pedidos desde el backend:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  /** Refresco en segundo plano: sin spinner y sin solapar peticiones; un fallo conserva lo ya mostrado. */
  const refrescarSilencioso = useCallback(async () => {
    if (refrescando.current) return;
    refrescando.current = true;
    try {
      const [listaPedidos, metricas] = await Promise.all([
        pedidoService.getPedidos(),
        pedidoService.getKpis(),
      ]);
      setOrders(listaPedidos || []);
      if (metricas) setKpis(metricas);
      setUltimaActualizacion(new Date().toISOString());
    } catch {
      // Se reintenta en el siguiente ciclo; no se interrumpe al usuario.
    } finally {
      refrescando.current = false;
    }
  }, []);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  useEffect(() => {
    const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
    const intervalo = setInterval(() => {
      if (visible()) refrescarSilencioso();
    }, REFRESCO_PEDIDOS_MS);
    const alVolver = () => {
      if (visible()) refrescarSilencioso();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [refrescarSilencioso]);

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = statusFilter === 'all' || o.estado === statusFilter;
    const term = searchTerm.toLowerCase().trim();
    if (!term) return matchesStatus;

    const matchesSearch =
      (o.numero_pedido && o.numero_pedido.toLowerCase().includes(term)) ||
      (o.cliente_nombre && o.cliente_nombre.toLowerCase().includes(term)) ||
      (o.whatsapp && o.whatsapp.includes(term)) ||
      (o.whatsapp_raw && o.whatsapp_raw.includes(term));

    return matchesStatus && matchesSearch;
  });

  const totalVentas = kpis.totalVentas || orders.reduce((acc, o) => acc + (Number(o.total) || 0), 0);
  const totalEntregados = kpis.totalEntregados;
  const totalEnCurso = kpis.totalEnCurso;

  const handleOpenDetail = async (order) => {
    setSelectedOrder(order);
    setShowDetailModal(true);
    try {
      const detalleCompleto = await pedidoService.getPedido(order.id);
      if (detalleCompleto) {
        setSelectedOrder(detalleCompleto);
      }
    } catch (err) {
      console.warn('Usando datos en caché para detalle de pedido:', err);
    }
  };

  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      const actualizado = await pedidoService.actualizarEstado(orderId, newStatus, `Cambio a ${newStatus}`);
      setOrders((prev) =>
        prev.map((ord) => (ord.id === orderId ? { ...ord, ...actualizado, estado: newStatus } : ord))
      );
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder((prev) => ({ ...prev, ...actualizado, estado: newStatus }));
      }
      pedidoService.getKpis().then((m) => {
        if (m) setKpis(m);
      }).catch(() => {});
    } catch (err) {
      console.error('Error al actualizar estado del pedido:', err);
    }
  };

  const handleNotificarDespachoChat = (order) => {
    if (order.estado !== 'entregado') {
      handleUpdateStatus(order.id, 'despachado');
    }
    const clienteId = order.cliente_id || '';
    const numPedido = encodeURIComponent(order.numero_pedido || '');
    navigate(`/chat?clienteId=${clienteId}&pedido=${numPedido}&action=despachado`);
  };

  const handleNavigateChat = (clienteId) => {
    navigate(`/chat?clienteId=${clienteId}`);
  };

  /**
   * Exporta un pedido a PDF o Excel. Si el registro no trae ítems, consulta el
   * detalle completo en el backend antes de generar el documento.
   */
  const handleExport = async (order, formato) => {
    try {
      let pedido = order;
      if (!pedido.items || pedido.items.length === 0) {
        const detalle = await pedidoService.getPedido(order.id);
        if (detalle) pedido = detalle;
      }

      let empresa = session?.empresa
        ? { ...session.empresa, nombre_comercial: session.empresa.nombre_comercial || session.empresa.nombre }
        : {};
      try {
        empresa = await empresaService.obtenerPerfil(empresaId);
      } catch (empresaError) {
        console.warn('No se pudo consultar el perfil empresarial; se usarán los datos de sesión:', empresaError);
      }

      if (formato === 'excel') {
        await exportPedidoToExcel(pedido, empresa);
      } else {
        exportPedidoToPdf(pedido, empresa);
      }

      showNotification({
        title: 'Exportación lista',
        message: `Pedido ${pedido.numero_pedido || pedido.id} descargado en ${formato === 'excel' ? 'Excel' : 'PDF'}.`,
        variant: 'success',
      });
    } catch (err) {
      console.error('Error al exportar el pedido:', err);
      showNotification({
        title: 'Error al exportar',
        message: err?.message
          ? `No se pudo generar el archivo: ${err.message}`
          : 'No se pudo generar el archivo. Intenta nuevamente.',
        variant: 'danger',
        delay: 3000,
      });
    }
  };

  return {
    statusFilter,
    setStatusFilter,
    searchTerm,
    setSearchTerm,
    selectedOrder,
    showDetailModal,
    setShowDetailModal,
    orders,
    filteredOrders,
    loading,
    totalOrders: kpis.totalOrders || orders.length,
    totalVentas,
    totalEntregados,
    totalEnCurso,
    cargarDatos,
    ultimaActualizacion,
    handleOpenDetail,
    handleUpdateStatus,
    handleNotificarDespachoChat,
    handleNavigateChat,
    handleExport,
  };
};

export default usePedidos;
