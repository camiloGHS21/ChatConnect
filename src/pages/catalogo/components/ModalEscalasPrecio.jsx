import { useState } from 'react';
import { Alert, Button, Form, Modal, Spinner, Table } from 'react-bootstrap';
import escalaPrecioService from '@/services/escalaPrecioService';
import { mensajeApi, useEscalasPrecio } from '../hooks/useEscalasPrecio';
import { SkeletonLines } from '@/components/skeleton';

const dinero = (n) => Number(n).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2 });

/** Calculadora: qué precio unitario se aplicaría a N unidades en una lista (usa lo ya guardado). */
const ProbarPrecio = ({ productoId, listas }) => {
  const [cantidad, setCantidad] = useState('1');
  const [lista, setLista] = useState('');
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const calcular = async () => {
    setError(''); setResultado(null);
    try {
      setResultado(await escalaPrecioService.calcular(productoId, { cantidad, listaPrecioId: lista }));
    } catch (e) {
      setError(mensajeApi(e, 'No se pudo calcular el precio.'));
    }
  };
  const origen = { escala: 'escala por cantidad', lista: 'precio de la lista', producto: 'precio base del producto' };
  return (
    <div className="border rounded p-3 mt-3 bg-light-subtle">
      <div className="fw-semibold fs-13 mb-2">Probar precio (con lo ya guardado)</div>
      <div className="d-flex flex-wrap gap-2 align-items-center">
        <Form.Control size="sm" type="number" min="1" style={{ width: 100 }} aria-label="Cantidad a probar" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
        <Form.Select size="sm" style={{ width: 200 }} aria-label="Lista a probar" value={lista} onChange={(e) => setLista(e.target.value)}>
          <option value="">Sin lista (precio base)</option>
          {listas.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
        </Form.Select>
        <Button size="sm" variant="outline-primary" onClick={calcular}>Calcular</Button>
        {resultado && <span className="fs-13" data-testid="resultado-precio"><strong>{dinero(resultado.precio)}</strong> por unidad ({origen[resultado.origen]})</span>}
        {error && <span className="text-danger fs-12">{error}</span>}
      </div>
    </div>
  );
};

/** Escalas de precio por cantidad de un producto (RF-06): rangos, vigencia opcional y precio unitario. */
const ModalEscalasPrecio = ({ producto, onHide }) => {
  const { filas, listas, cargando, guardando, error, guardado, cambiar, agregar, quitar, guardar } = useEscalasPrecio(producto.id);
  const num = (i, campo) => (e) => cambiar(i, campo, e.target.value);

  return (
    <Modal show onHide={onHide} size="xl" centered>
      <Modal.Header closeButton>
        <Modal.Title className="fs-16">Escalas de precio — {producto.name}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <p className="text-muted fs-12">
          Define el precio unitario según la cantidad que lleve el cliente. Deja «Hasta» vacío para «en adelante». Dos escalas de la misma lista no pueden cubrir las mismas cantidades en las mismas fechas.
        </p>
        {error && <Alert variant="danger" className="py-2 fs-13">{error}</Alert>}
        {guardado && <Alert variant="success" className="py-2 fs-13">Escalas guardadas.</Alert>}
        {cargando ? (
          <SkeletonLines lineas={4} label="Cargando escalas de precio…" className="py-2" />
        ) : (
          <>
            <div className="table-responsive">
              <Table size="sm" className="align-middle fs-13 mb-2">
                <thead><tr><th>Lista</th><th>Desde</th><th>Hasta</th><th>Precio unitario (COP)</th><th>Vigente desde</th><th>Vigente hasta</th><th>Activa</th><th /></tr></thead>
                <tbody>
                  {filas.length === 0 && <tr><td colSpan={8} className="text-muted text-center py-3">Sin escalas: se usa el precio de la lista o el precio base.</td></tr>}
                  {filas.map((f, i) => (
                    <tr key={i}>
                      <td style={{ minWidth: 160 }}>
                        <Form.Select size="sm" aria-label={`Lista de la escala ${i + 1}`} value={f.lista_precio_id} onChange={num(i, 'lista_precio_id')}>
                          <option value="">Elegir…</option>
                          {listas.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
                        </Form.Select>
                      </td>
                      <td><Form.Control size="sm" type="number" min="1" style={{ width: 90 }} aria-label={`Desde de la escala ${i + 1}`} value={f.cantidad_minima} onChange={num(i, 'cantidad_minima')} /></td>
                      <td><Form.Control size="sm" type="number" min="1" style={{ width: 90 }} placeholder="∞" aria-label={`Hasta de la escala ${i + 1}`} value={f.cantidad_maxima} onChange={num(i, 'cantidad_maxima')} /></td>
                      <td><Form.Control size="sm" type="number" min="0" step="0.01" style={{ width: 130 }} aria-label={`Precio de la escala ${i + 1}`} value={f.precio} onChange={num(i, 'precio')} /></td>
                      <td><Form.Control size="sm" type="date" aria-label={`Vigente desde de la escala ${i + 1}`} value={f.fecha_inicio} onChange={num(i, 'fecha_inicio')} /></td>
                      <td><Form.Control size="sm" type="date" aria-label={`Vigente hasta de la escala ${i + 1}`} value={f.fecha_fin} onChange={num(i, 'fecha_fin')} /></td>
                      <td className="text-center"><Form.Check aria-label={`Activa la escala ${i + 1}`} checked={f.activo} onChange={(e) => cambiar(i, 'activo', e.target.checked)} /></td>
                      <td><Button size="sm" variant="outline-danger" aria-label={`Quitar la escala ${i + 1}`} onClick={() => quitar(i)}>Quitar</Button></td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
            <Button size="sm" variant="outline-secondary" onClick={agregar} disabled={listas.length === 0}>Agregar escala</Button>
            {listas.length === 0 && <span className="text-muted fs-12 ms-2">Crea primero una lista de precios en Configuración ▸ Precios.</span>}
            <ProbarPrecio productoId={producto.id} listas={listas} />
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="light" onClick={onHide} disabled={guardando}>Cerrar</Button>
        <Button variant="primary" onClick={guardar} disabled={guardando || cargando}>
          {guardando && <Spinner size="sm" className="me-2" />}Guardar escalas
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default ModalEscalasPrecio;
