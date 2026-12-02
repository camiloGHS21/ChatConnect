import HttpClient from '@/helpers/httpClient';

/** Usuarios de la empresa (solo administradores). La empresa la impone el backend desde el JWT. */
const usuarioService = {
  async listar() {
    return (await HttpClient.get('/usuarios')).data;
  },
  async crear(datos) {
    return (await HttpClient.post('/usuarios', datos)).data;
  },
  async actualizar(id, cambios) {
    return (await HttpClient.patch(`/usuarios/${id}`, cambios)).data;
  },
};

/** Mensaje legible de un error de la API. */
export function mensajeDeError(error, porDefecto = 'No se pudo completar la operación.') {
  const data = error?.response?.data;
  const mensaje = data?.error || data?.message;
  if (Array.isArray(mensaje)) return mensaje.join(', ');
  return typeof mensaje === 'string' && mensaje ? mensaje : porDefecto;
}

export default usuarioService;
