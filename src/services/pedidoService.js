import HttpClient from '@/helpers/httpClient';
import { getEmpresaIdSesion } from '@/helpers/sesion';

/**
 * ============================================================================
 * SERVICIO DE PEDIDOS (Frontend ──► Backend NestJS ──► PostgreSQL)
 * ============================================================================
 * Conecta la interfaz de usuario con la API de Pedidos y órdenes de WhatsApp.
 */
export const pedidoService = {
  /**
   * Obtiene la lista de pedidos de la empresa con filtros opcionales.
   */
  async getPedidos(empresaId = getEmpresaIdSesion(), params = {}) {
    const query = new URLSearchParams({
      empresa_id: String(empresaId),
      ...(params.estado && params.estado !== 'all' ? { estado: params.estado } : {}),
      ...(params.search ? { search: params.search } : {}),
    }).toString();

    const res = await HttpClient.get(`/pedido?${query}`);
    return res.data;
  },

  /**
   * Obtiene las métricas KPI consolidadas en tiempo real.
   */
  async getKpis(empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/pedido/kpis?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Consulta el detalle completo de un pedido específico.
   */
  async getPedido(id, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/pedido/${id}?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Productos activos con precio, impuestos y disponibilidad para armar un pedido.
   */
  async getCatalogoVenta(empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/pedido/catalogo?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Categorías y subcategorías activas de la empresa.
   */
  async getCategoriasVenta(empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/pedido/categorias?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Crea un pedido en PostgreSQL y reserva su inventario.
   */
  async crearPedido(datos, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.post(`/pedido?empresa_id=${empresaId}`, datos);
    return res.data;
  },

  /**
   * Reemplaza el contenido de un borrador o pedido confirmado.
   */
  async actualizarPedido(id, datos, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.put(`/pedido/${id}?empresa_id=${empresaId}`, datos);
    return res.data;
  },

  /**
   * Pedido editable con la forma del punto de venta (variante y opciones de cada línea).
   */
  async getPedidoEdicion(id, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/pedido/${id}/edicion?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Actualiza el estado del pedido en PostgreSQL (con historial).
   */
  async actualizarEstado(id, estado, comentario, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.patch(`/pedido/${id}/estado?empresa_id=${empresaId}`, { estado, comentario });
    return res.data;
  },
};

export default pedidoService;
