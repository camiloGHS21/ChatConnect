import HttpClient from '@/helpers/httpClient';
import { getEmpresaIdSesion } from '@/helpers/sesion';

/**
 * ============================================================================
 * SERVICIO DEL PANEL DE INICIO (Frontend ──► Backend NestJS ──► PostgreSQL)
 * ============================================================================
 * Consume el resumen consolidado con datos reales de la base de datos.
 */
export const dashboardService = {
  /**
   * Obtiene el resumen del dashboard para la empresa indicada.
   */
  async getResumen(empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/dashboard?empresa_id=${empresaId}`);
    return res.data;
  },
};

export default dashboardService;
