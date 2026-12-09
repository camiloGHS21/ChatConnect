import { useEffect, useState } from 'react';

/** Diálogo abierto de la venta (descuento, nota o cobro); F12 abre el cobro si hay productos. */
export default function useDialogoVenta(vacia) {
  const [dialogo, setDialogo] = useState(null);

  useEffect(() => {
    const alPresionar = (e) => {
      if (e.key !== 'F12') return;
      e.preventDefault();
      if (!vacia) setDialogo((actual) => actual || 'cobro');
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, [vacia]);

  return [dialogo, setDialogo];
}
