/** Configuración de licencias. Sin servidor o sin clave no se exige licencia a nadie. */
export function licenciaConfig() {
  const servidor = (process.env.LICENCIA_SERVIDOR_URL || '').replace(/\/+$/, '');
  const clave = process.env.LICENCIA_APP_KEY || '';
  return {
    servidor,
    clave,
    appId: process.env.LICENCIA_APP_ID || 'chatconnect',
    dias: Number(process.env.LICENCIA_DIAS) || 30,
    aplica: Boolean(servidor && clave),
  };
}
