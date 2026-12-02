import HttpClient from '@/helpers/httpClient';

/** Escalas de precio por cantidad (RF-06). Solo administradores; la empresa la impone el JWT. */
const escalaPrecioService = {
  async listar(productoId) {
    return (await HttpClient.get(`/escalas-precio/producto/${productoId}`)).data;
  },
  async guardar(productoId, escalas) {
    return (await HttpClient.put(`/escalas-precio/producto/${productoId}`, { escalas })).data;
  },
  /** Precio unitario aplicable a `cantidad` unidades en una lista. */
  async calcular(productoId, { cantidad, listaPrecioId }) {
    const q = new URLSearchParams({ cantidad: String(cantidad) });
    if (listaPrecioId) q.set('lista_precio_id', String(listaPrecioId));
    return (await HttpClient.get(`/escalas-precio/producto/${productoId}/calcular?${q}`)).data;
  },
};

export default escalaPrecioService;
