import { useState } from 'react';
import clsx from 'clsx';
import PageMetaData from '@/components/PageTitle';
import PedidoExitoso from './components/PedidoExitoso';
import PosEscritorio from './components/PosEscritorio';
import PosMovil from './components/PosMovil';
import SelectorOpciones from './components/SelectorOpciones';
import useCatalogoVenta from './useCatalogoVenta';
import useEsMovil from './useEsMovil';
import useVenta from './useVenta';
import { faltantes, seleccionInicial, tieneOpciones, varianteDeCodigo } from './utils/opciones';

const NuevoPedidoPage = () => {
  const catalogo = useCatalogoVenta();
  const venta = useVenta({ productos: catalogo.productos, onGuardado: catalogo.cargar });
  const [porConfigurar, setPorConfigurar] = useState(null);
  const movil = useEsMovil();
  const Pos = movil ? PosMovil : PosEscritorio;

  /** Sin opciones se agrega de una; un código de variante completo también; lo demás abre el selector. */
  const elegir = (producto, codigo = '') => {
    if (!tieneOpciones(producto)) return venta.agregar(producto);
    const variante = varianteDeCodigo(producto, codigo);
    if (variante && !faltantes(producto, seleccionInicial(producto, variante), variante).length) {
      return venta.agregar(producto, { variante });
    }
    return setPorConfigurar({ producto, variante });
  };

  return (
    <div className={clsx('np-pos', movil ? 'np-movil' : 'np-escritorio')}>
      <PageMetaData title="Nuevo pedido - ChatConnect" />
      <Pos catalogo={catalogo} venta={venta} onElegir={elegir} />

      {porConfigurar && (
        <SelectorOpciones
          producto={porConfigurar.producto}
          varianteInicial={porConfigurar.variante}
          disponiblePara={venta.disponiblePara}
          onAgregar={venta.agregar}
          onCerrar={() => setPorConfigurar(null)}
        />
      )}
      {venta.exito && <PedidoExitoso pedido={venta.exito} onCerrar={venta.cerrarExito} />}
    </div>
  );
};

export default NuevoPedidoPage;
