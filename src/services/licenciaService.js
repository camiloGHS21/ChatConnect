import HttpClient from '@/helpers/httpClient';

/** Licencia de la empresa de la sesión. */
const licenciaService = {
  async estado() {
    return (await HttpClient.get('/licencia')).data;
  },
  async activar(codigo) {
    return (await HttpClient.post('/licencia/activar', { codigo })).data;
  },
};

export default licenciaService;
