import { useEffect, useState } from 'react';
import { Routes, useLocation } from 'react-router-dom';

const SALIDA_MS = 170;
const reduceMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Rutas con transición: al navegar, el contenido de la página actual sale (fade + desliza hacia arriba)
 * y recién entonces se monta la página nueva, que entra en cascada. Mientras tanto una barra de
 * progreso fina cruza la parte de arriba. Los estilos están en `pages/_motion.scss`.
 *
 * - Solo se anima si cambia la ruta (pathname); un cambio de parámetros (?cliente_id=…) es inmediato.
 * - Si no hay contenido de panel en pantalla (login, punto de venta) o se pidió reducir movimiento,
 *   el cambio es inmediato y no se espera nada.
 */
export default function AnimatedRoutes({ children }) {
  const location = useLocation();
  const [mostrada, setMostrada] = useState(location);
  const [fase, setFase] = useState('entra');
  const [ciclo, setCiclo] = useState(0);

  useEffect(() => {
    if (location === mostrada) return undefined;
    const completar = (animado) => {
      setMostrada(location);
      if (animado) {
        setCiclo((c) => c + 1);
        setFase('entra');
      }
    };
    const hayPanel = Boolean(document.querySelector('.page-content .container-xxl'));
    if (location.pathname === mostrada.pathname || !hayPanel || reduceMovimiento()) {
      completar(false);
      return undefined;
    }
    setFase('sale');
    const temporizador = setTimeout(() => completar(true), SALIDA_MS);
    return () => clearTimeout(temporizador);
  }, [location, mostrada]);

  return (
    <div className={`route-transition route-${fase} route-ciclo-${ciclo % 2}`}>
      {ciclo > 0 || fase === 'sale' ? <span key={`${ciclo}-${fase}`} className={`route-progress route-progress-${fase}`} aria-hidden="true" /> : null}
      <Routes location={mostrada}>{children}</Routes>
    </div>
  );
}
