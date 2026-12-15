import { useState, useEffect } from 'react';
import { Modal, Button, Form, Alert, Spinner } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import inventarioService from '@/services/inventarioService';
import SelectorAtributoStock from './SelectorAtributoStock';
import useOpcionesExistencia from './useOpcionesExistencia';

const MOTIVOS = {
  agregar: ['Entrada de mercancía / Proveedor', 'Devolución de cliente', 'Ajuste manual de conteo físico', 'Corrección de inventario inicial'],
  quitar: ['Venta por fuera de la plataforma', 'Producto dañado o perdido', 'Devolución a proveedor', 'Ajuste manual de conteo físico'],
};

/** Suma o retira unidades de la existencia actual (no la reemplaza). */
const ModalAjustarStock = ({ show, onHide, producto, onStockUpdated, modo = 'agregar' }) => {
  const quitar = modo === 'quitar';
  const [sinVariante, setSinVariante] = useState(false);
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState(MOTIVOS[modo][0]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [varianteId, setVarianteId] = useState('');
  const seleccion = useOpcionesExistencia(producto, show);

  useEffect(() => {
    if (producto && show) {
      setVarianteId('');
      setCantidad('');
      setMotivo(MOTIVOS[modo][0]);
      setSinVariante(false);
      setError('');
    }
  }, [producto, show, modo]);

  if (!producto) return null;

  const variantes = producto.variantes || [];
  // Solo las opciones configuradas para este producto definen el ajuste.
  // Sin existencias repartidas por variante no hay talla que elegir para quitar: se resta del total.
  const porOpciones = seleccion.grupos.length > 0 && (!quitar || variantes.length > 0);
  const bloqueado = seleccion.cargando || seleccion.error;
  const porVariante = !bloqueado && !porOpciones && variantes.length > 0;
  // Al quitar también se pueden retirar las unidades que entraron sin talla ni color.
  const libres = quitar && porOpciones ? variantes.find((v) => Number(v.id) === 0) : null;
  const elegida = porOpciones ? String(seleccion.varianteId) : varianteId;
  const variante = sinVariante ? libres : variantes.find((v) => String(v.id) === elegida);
  const faltaVariante = !sinVariante && (porOpciones ? !seleccion.completo : porVariante && !variante);
  // Lo que se está ajustando: la variante elegida o, si el stock es común, el producto completo.
  const nueva = porOpciones && !faltaVariante && !variante;
  const actual = nueva ? { existencia: 0, reservado: 0 } : variante || producto;
  const existenciaActual = Number(actual.existencia) || 0;

  const sumando = cantidad === '' ? 0 : Number(cantidad);
  const cantidadValida = Number.isInteger(sumando) && sumando > 0;
  const retirables = Math.max(0, existenciaActual - (Number(actual.reservado) || 0));
  const sobrepasa = quitar && cantidadValida && sumando > retirables;
  const delta = cantidadValida && !sobrepasa ? sumando : 0;
  const quedaran = existenciaActual + (quitar ? -delta : delta);
  const seleccionVisible = {
    ...seleccion,
    elegidos: sinVariante ? {} : seleccion.elegidos,
    elegir: (grupo, valor) => {
      setSinVariante(false);
      setError('');
      seleccion.elegir(grupo, valor);
    },
  };

  const elegirVariante = (id) => {
    setError('');
    setVarianteId(id);
  };

  const handleSave = async () => {
    setError('');
    if (bloqueado) return;
    if (faltaVariante) {
      setError(porOpciones ? `Elige las opciones de las unidades que vas a ${modo}.` : `Elige la variante a la que vas a ${modo} unidades.`);
      return;
    }
    if (!cantidadValida) {
      setError(`Ingresa un número entero mayor que 0 para ${modo}.`);
      return;
    }
    if (sobrepasa) {
      setError(`Solo puedes quitar hasta ${retirables} unidades.`);
      return;
    }

    try {
      setLoading(true);
      const productoId = producto.id || producto.producto_id;
      const updated = quitar
        ? await inventarioService.quitarStock(productoId, sumando, motivo, undefined, variante?.id)
        : await inventarioService.agregarStock(
          productoId, sumando, motivo, undefined,
          porOpciones ? undefined : variante?.id, porOpciones ? seleccion.componentes : undefined,
        );
      if (onStockUpdated) onStockUpdated(updated);
      onHide();
    } catch (err) {
      console.error('Error al ajustar existencias en PostgreSQL:', err);
      const msg = err.response?.data?.message || err.message || 'Error al actualizar existencias.';
      setError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal show={show} onHide={onHide} centered backdrop="static" scrollable fullscreen="sm-down">
      <Modal.Header closeButton closeLabel="Cerrar" className="py-2 px-3 border-bottom">
        <Modal.Title className="fs-15 fw-semibold text-body-emphasis">
          {quitar ? 'Quitar Existencia de Bodega' : 'Agregar Existencia a Bodega'}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="p-3">
        {error && (
          <Alert variant="danger" dismissible onClose={() => setError('')} className="py-2 fs-12 mb-3">
            {error}
          </Alert>
        )}

        <div className="p-2 mb-3 bg-light rounded">
          <div className="fw-bold text-dark fs-14 text-break">{producto.nombre}</div>
          <div className="d-flex align-items-center flex-wrap gap-2 mt-1">
            <span className="badge bg-secondary-subtle text-secondary font-monospace">
              {producto.sku}
            </span>
            <span className="text-muted fs-12">{producto.categoria}</span>
          </div>
          <div className="d-flex flex-wrap justify-content-between gap-1 mt-2 pt-2 border-top fs-12">
            <span>{faltaVariante ? 'Existencia total' : 'Existencia actual'}: <strong>{actual.existencia} uds</strong></span>
            <span>Reservado WhatsApp: <strong className="text-warning">{actual.reservado} {Number(actual.reservado) === 1 ? 'ud' : 'uds'}</strong></span>
          </div>
        </div>

        {seleccion.cargando && <p role="status">Consultando atributos…</p>}
        {seleccion.error && (
          <Alert variant="warning" className="py-2 fs-13">
            No se pudieron consultar los atributos.
            <Button variant="link" size="sm" onClick={seleccion.recargar}>Reintentar</Button>
          </Alert>
        )}
        {seleccion.atributos.length > 0 && (!quitar || porOpciones) && <SelectorAtributoStock seleccion={seleccionVisible} />}
        {libres && (
          <Button size="sm" className="mb-3" variant={sinVariante ? 'primary' : 'outline-secondary'} aria-pressed={sinVariante} onClick={() => setSinVariante(true)}>
            Sin variante asignada ({libres.existencia} uds)
          </Button>
        )}
        {!quitar && porOpciones && !variantes.length && Number(producto.existencia) > 0 && (
          <Alert variant="warning" className="py-2 fs-12 mb-3">
            Las {producto.existencia} uds que ya tienes quedan como «Sin variante asignada».
          </Alert>
        )}

        {porVariante && (
          <Form.Group className="mb-3" controlId="ajuste-variante">
            <Form.Label className="fs-12 fw-medium mb-1">{quitar ? 'Variante de la que quitas *' : 'Variante a la que agregas *'}</Form.Label>
            <Form.Select value={varianteId} onChange={(e) => elegirVariante(e.target.value)}>
              <option value="">Elige una variante…</option>
              {variantes.map((v) => (
                <option key={v.id} value={String(v.id)}>
                  {[v.nombre, v.sku !== v.nombre ? v.sku : ''].filter(Boolean).join(' · ')} — {v.existencia} uds
                </option>
              ))}
            </Form.Select>
            <Form.Text className="text-muted">Las demás variantes no cambian.</Form.Text>
          </Form.Group>
        )}

        <Form.Group className="mb-3">
          <Form.Label className="fs-12 fw-medium mb-1">
            Unidades a {modo} *
          </Form.Label>
          <Form.Control
            type="number"
            min="1"
            max={quitar ? retirables : undefined}
            step="1"
            inputMode="numeric"
            placeholder="0"
            disabled={bloqueado || faltaVariante}
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            className="fw-bold fs-16"
          />
          {quitar && !faltaVariante && (
            <Form.Text className={sobrepasa || !retirables ? 'text-danger' : 'text-muted'}>
              {retirables ? `Puedes quitar hasta ${retirables} uds.` : 'No hay unidades para quitar.'}
            </Form.Text>
          )}
        </Form.Group>

        <div className="d-flex align-items-center justify-content-between text-center gap-2 p-2 mb-3 rounded border" aria-live="polite">
          <div className="flex-fill">
            <div className="text-muted fs-11">Tienes</div>
            <div className="fw-bold fs-16">{existenciaActual}</div>
          </div>
          <div className={`fw-bold fs-16 ${!delta ? 'text-muted' : quitar ? 'text-danger' : 'text-success'}`}>{quitar ? '−' : '+'} {delta}</div>
          <div className="text-muted">=</div>
          <div className="flex-fill">
            <div className="text-muted fs-11">Quedarán</div>
            <div className={`fw-bold fs-16 ${!delta ? '' : quitar ? 'text-danger' : 'text-success'}`}>{quedaran}</div>
          </div>
        </div>

        <Form.Group className="mb-2">
          <Form.Label className="fs-12 fw-medium mb-1">Motivo / Observación</Form.Label>
          <Form.Select
            size="sm"
            id="ajuste-motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          >
            {MOTIVOS[modo].map((m) => <option key={m} value={m}>{m}</option>)}
          </Form.Select>
        </Form.Group>
      </Modal.Body>
      <Modal.Footer className="py-2 px-3">
        <Button variant="outline-secondary" size="sm" onClick={onHide} disabled={loading}>
          Cancelar
        </Button>
        <Button
          variant={quitar ? 'danger' : 'primary'}
          size="sm"
          onClick={handleSave}
          disabled={loading || bloqueado || faltaVariante || sobrepasa || (quitar && !retirables)}
          className="d-flex align-items-center gap-1"
        >
          {loading && <Spinner size="sm" animation="border" />}
          <IconifyIcon icon={quitar ? 'bx:minus' : 'bx:plus'} />
          {quitar ? 'Quitar del inventario' : 'Agregar al inventario'}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default ModalAjustarStock;
