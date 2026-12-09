import { useSyncExternalStore } from 'react';

/** Por debajo de este ancho el punto de venta usa la pantalla de celular (catálogo y venta por separado). */
const CONSULTA = '(max-width: 991.98px)';

const suscribir = (aviso) => {
  const lista = window.matchMedia(CONSULTA);
  lista.addEventListener('change', aviso);
  return () => lista.removeEventListener('change', aviso);
};

export default function useEsMovil() {
  return useSyncExternalStore(suscribir, () => window.matchMedia(CONSULTA).matches, () => false);
}
