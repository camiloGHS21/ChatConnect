import HttpClient from '@/helpers/httpClient';
import { getEmpresaIdSesion } from '@/helpers/sesion';

/**
 * Servicio de Bodegas (Frontend ──► Backend NestJS ──► PostgreSQL).
 */
export const bodegaService = {
  async getBodegas(empresaId = getEmpresaIdSesion(), soloActivas = false) {
    const query = new URLSearchParams({
      empresa_id: String(empresaId),
      ...(soloActivas ? { solo_activas: 'true' } : {}),
    }).toString();
    const res = await HttpClient.get(`/inventario/bodegas?${query}`);
    return res.data;
  },

  async crearBodega(payload, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.post(`/inventario/bodegas?empresa_id=${empresaId}`, payload);
    return res.data;
  },

  async actualizarBodega(idBodega, payload, empresaId = getEmpresaIdSesion()) {
    const res = await HttpClient.patch(`/inventario/bodegas/${idBodega}?empresa_id=${empresaId}`, payload);
    return res.data;
  },
};

export default bodegaService;
