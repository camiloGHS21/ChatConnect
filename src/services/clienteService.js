import HttpClient from '@/helpers/httpClient';
import { getEmpresaIdSesion } from '@/helpers/sesion';

/**
 * ============================================================================
 * SERVICIO DE CLIENTES (CRM WhatsApp ──► Backend NestJS ──► PostgreSQL)
 * ============================================================================
 * Conecta las vistas de Clientes con los datos reales en public.tercero y public.pedido.
 */
export const clienteService = {
  /**
   * Obtiene la lista de clientes con métricas consolidadas y filtros opcionales.
   */
  async getClientes(empresaId = getEmpresaIdSesion(), params = {}) {
    const query = new URLSearchParams({
      empresa_id: String(empresaId),
      ...(params.search ? { search: params.search } : {}),
    }).toString();

    const res = await HttpClient.get(`/clientes?${query}`);
    return res.data;
  },

  /**
   * Obtiene las métricas KPI consolidadas en tiempo real.
   */
  async getKpis(empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/clientes/kpis?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Consulta la ficha detallada de un cliente con su historial de pedidos.
   */
  async getCliente(id, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/clientes/${id}?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Registra un nuevo cliente en el CRM (public.tercero).
   */
  async crearCliente(datos, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.post(`/clientes?empresa_id=${empresaId}`, datos);
    return res.data;
  },

  /**
   * Actualiza los datos de un cliente existente.
   */
  async actualizarCliente(id, datos, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.patch(`/clientes/${id}?empresa_id=${empresaId}`, datos);
    return res.data;
  },
};

export default clienteService;
