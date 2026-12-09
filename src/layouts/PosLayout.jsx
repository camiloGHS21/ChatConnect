import { Suspense } from 'react';
import Preloader from '@/components/Preloader';

/** Pantalla completa para el punto de venta: sin menú lateral ni barra superior del panel. */
const PosLayout = ({ children }) => (
  <Suspense fallback={<Preloader />}>{children}</Suspense>
);

export default PosLayout;
