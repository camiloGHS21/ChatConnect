import { useEffect } from 'react';
import { etiquetarTablas } from '@/utils/stackedTables';

// Teléfono y tablet: ambos necesitan las etiquetas (tarjetas en teléfono, columna de acciones fija en tablet).
const PANTALLA_CHICA = '(max-width: 1199.98px)';

/** Etiqueta las celdas de todas las tablas de la página mientras se ve en teléfono o tablet. */
export default function useStackedTables() {
  useEffect(() => {
    const consulta = window.matchMedia(PANTALLA_CHICA);
    let cuadro = 0;
    const ejecutar = () => {
      cuadro = 0;
      if (consulta.matches) etiquetarTablas();
    };
    const programar = () => {
      if (!cuadro) cuadro = requestAnimationFrame(ejecutar);
    };
    // Solo cambios de estructura o de texto: poner atributos no vuelve a disparar el observador.
    const observador = new MutationObserver(programar);
    observador.observe(document.body, { childList: true, subtree: true, characterData: true });
    consulta.addEventListener('change', programar);
    programar();
    return () => {
      observador.disconnect();
      consulta.removeEventListener('change', programar);
      if (cuadro) cancelAnimationFrame(cuadro);
    };
  }, []);
}
