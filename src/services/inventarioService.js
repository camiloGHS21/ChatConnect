import HttpClient from '@/helpers/httpClient';
import { getEmpresaIdSesion } from '@/helpers/sesion';

/**
 * ============================================================================
 * SERVICIO DE INVENTARIO (Frontend ──► Backend NestJS ──► PostgreSQL)
 * ============================================================================
 * Conecta las vistas de Control de Inventario con las existencias en tiempo real.
 */
export const inventarioService = {
  /**
   * Obtiene la lista de inventario con filtros de búsqueda y nivel.
   */
  async getInventario(empresaId = getEmpresaIdSesion(), params = {}) {
    const query = new URLSearchParams({
      empresa_id: String(empresaId),
      ...(params.search ? { search: params.search } : {}),
      ...(params.filter && params.filter !== 'all' ? { filter: params.filter } : {}),
    }).toString();

    const res = await HttpClient.get(`/inventario?${query}`);
    return res.data;
  },

  /**
   * Obtiene los KPIs consolidados de existencias, reservas y stock crítico.
   */
  async getKpis(empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/inventario/kpis?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Ajusta la existencia física de un producto. `varianteId` es obligatorio si lleva inventario
   * por variante (0 = unidades sin variante asignada).
   */
  async ajustarStock(productoId, nuevaExistencia, motivo = '', empresaId = getEmpresaIdSesion(), varianteId) {
    const res = await HttpClient.post(`/inventario/${productoId}/ajuste?empresa_id=${empresaId}`, {
      existencia: Number(nuevaExistencia),
      motivo,
      ...(varianteId === undefined ? {} : { variante_id: varianteId }),
    });
    return res.data;
  },

  /** Retira unidades de la existencia actual; nunca por debajo de lo reservado. */
  async quitarStock(productoId, cantidad, motivo = '', empresaId = getEmpresaIdSesion(), varianteId) {
    const res = await HttpClient.post(`/inventario/${productoId}/ajuste?empresa_id=${empresaId}`, {
      incremento: -Number(cantidad),
      motivo,
      ...(varianteId === undefined ? {} : { variante_id: varianteId }),
    });
    return res.data;
  },

  /** Atributos y variantes que se pueden elegir al agregar existencias. */
  async getOpcionesExistencia(productoId, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.get(`/inventario/${productoId}/atributos?empresa_id=${empresaId}`);
    return res.data;
  },

  /**
   * Agrega unidades a la existencia actual (entrada de mercancía). El servidor suma sobre lo que
   * haya en ese momento, así no pisa ventas o reservas simultáneas. `varianteId` es obligatorio si
   * el producto lleva inventario por variante (0 = unidades sin variante asignada).
   * `componentes` (p. ej. la talla elegida) reemplaza a `varianteId`: la variante se crea si falta.
   */
  async agregarStock(productoId, cantidad, motivo = '', empresaId = getEmpresaIdSesion(), varianteId, componentes) {
    const res = await HttpClient.post(`/inventario/${productoId}/ajuste?empresa_id=${empresaId}`, {
      incremento: Number(cantidad),
      motivo,
      ...(varianteId === undefined ? {} : { variante_id: varianteId }),
      ...(componentes?.length ? { componentes } : {}),
    });
    return res.data;
  },
};

export default inventarioService;
