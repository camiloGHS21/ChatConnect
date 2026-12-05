import { useState } from 'react';
import clsx from 'clsx';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { resolveProductImageUrl } from '@/helpers/product';

/** La misma imagen que muestra Productos; si no tiene o falla la carga, el ícono de paquete. */
const ProductoImagen = ({ producto, className }) => {
  const [fallida, setFallida] = useState(null);
  const src = resolveProductImageUrl(producto.imagen);

  if (src && fallida !== src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        className={clsx('np-imagen object-fit-contain rounded', className)}
        onError={() => setFallida(src)}
      />
    );
  }
  return (
    <span className={clsx('np-imagen np-sin-foto bg-light rounded text-primary', className)}>
      <IconifyIcon icon="bx:package" />
    </span>
  );
};

export default ProductoImagen;
