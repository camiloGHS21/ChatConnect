import { useState } from 'react';
import { Button, Card, Col, Row } from 'react-bootstrap';
import PageMetaData from '@/components/PageTitle';
import PageBreadcrumb from '@/components/layout/PageBreadcrumb';
import { formatoCop } from '../utils/pedidoFormato';
import PanelProductos from './components/PanelProductos';
import PanelVenta from './components/PanelVenta';
import PedidoExitoso from './components/PedidoExitoso';
import SelectorOpciones from './components/SelectorOpciones';
import useCatalogoVenta from './useCatalogoVenta';
import useVenta from './useVenta';
import { faltantes, seleccionInicial, tieneOpciones, varianteDeCodigo } from './utils/opciones';

const NuevoPedidoPage = () => {
  const catalogo = useCatalogoVenta();
  const venta = useVenta({ productos: catalogo.productos, onGuardado: catalogo.cargar });
  const [porConfigurar, setPorConfigurar] = useState(null);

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
    <div className="np-pos">
      <PageMetaData title="Nuevo pedido - ChatConnect" />
      <PageBreadcrumb title="Nuevo pedido" subName="Pedidos" subTo="/pedidos" />

      <Row className="gx-3 np-columnas">
        <Col xl={7} className="np-columna-productos">
          <PanelProductos catalogo={catalogo} venta={venta} onElegir={elegir} />
        </Col>
        <Col xl={5} className="np-columna-venta">
          <Card as="aside" id="np-venta" className="np-venta" aria-label="Venta actual">
            <PanelVenta catalogo={catalogo} venta={venta} />
          </Card>
        </Col>
      </Row>

      {venta.unidades > 0 && (
        <Button className="np-flotante d-xl-none" onClick={() => document.getElementById('np-venta')?.scrollIntoView({ behavior: 'smooth' })}>
          <span>Ver venta · {venta.unidades} und</span>
          <strong>{formatoCop(venta.totales.total)}</strong>
        </Button>
      )}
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
