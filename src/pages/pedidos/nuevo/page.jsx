import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import PageMetaData from '@/components/PageTitle';
import pedidoService from '@/services/pedidoService';
import { useNotificationContext } from '@/context/useNotificationContext';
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
  const [params, setParams] = useSearchParams();
  const { showNotification } = useNotificationContext();
  const idEditar = params.get('editar');
  const venta = useVenta({
    productos: catalogo.productos,
    onGuardado: () => {
      catalogo.cargar();
      setParams({}, { replace: true });
    },
  });
  const cargado = useRef(null);

  /** Con `?editar=ID` se reabre el pedido en el punto de venta cuando el catálogo ya está listo. */
  useEffect(() => {
    if (!idEditar) {
      cargado.current = null;
      return;
    }
    if (catalogo.loading || cargado.current === idEditar) return;
    cargado.current = idEditar;
    pedidoService
      .getPedidoEdicion(idEditar)
      .then((pedido) => venta.cargarEdicion(pedido, catalogo.clientes.find((c) => Number(c.id) === pedido.cliente_id)))
      .catch((err) => {
        const detalle = err.response?.data?.message || err.message;
        showNotification({ title: 'No se pudo abrir el pedido', message: String(detalle), variant: 'danger', delay: 5000 });
        setParams({}, { replace: true });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idEditar, catalogo.loading]);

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
