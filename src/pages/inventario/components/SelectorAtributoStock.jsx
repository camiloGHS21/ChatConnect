import { useState } from 'react';
import { Button, Form, InputGroup } from 'react-bootstrap';
import productoService from '@/services/productoService';

/** Opciones de un atributo como botones, con la posibilidad de crear una que falte. */
const Grupo = ({ atributo, elegido, onElegir, onCreada, onError }) => {
  const [nueva, setNueva] = useState(null);

  const crear = async () => {
    const nombre = (nueva || '').trim();
    if (!nombre) return;
    try {
      const creada = await productoService.crearComponente({ atributo_id: atributo.id, nombre });
      await onCreada();
      onElegir(Number(creada.id));
      setNueva(null);
    } catch (err) {
      onError(err.response?.data?.message || 'No se pudo crear la opción.');
    }
  };

  return (
    <fieldset className="mb-3">
      <legend className="fs-12 fw-medium mb-1">{atributo.nombre} *</legend>
      <div className="d-flex flex-wrap gap-2">
        {atributo.componentes.map((c) => (
          <Button key={c.id} size="sm" variant={elegido === c.id ? 'primary' : 'outline-secondary'} aria-pressed={elegido === c.id} onClick={() => onElegir(c.id)}>
            {c.nombre}
          </Button>
        ))}
        {nueva === null && (
          <Button size="sm" variant="link" className="text-decoration-none px-1" onClick={() => setNueva('')}>+ Otra</Button>
        )}
      </div>
      {nueva !== null && (
        <InputGroup size="sm" className="mt-2">
          <Form.Control autoFocus aria-label={`Nueva opción de ${atributo.nombre}`} placeholder="Ej: XXXL" value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); crear(); } }} />
          <Button variant="primary" onClick={crear} disabled={!nueva.trim()}>Crear</Button>
          <Button variant="outline-secondary" onClick={() => setNueva(null)}>Cancelar</Button>
        </InputGroup>
      )}
    </fieldset>
  );
};

/** Elegir talla, color u otro atributo de las unidades que entran. */
const SelectorAtributoStock = ({ seleccion, onError }) => {
  const [cargando, setCargando] = useState(false);
  const { asignados, atributos, grupos, atributoId, elegidos } = seleccion;

  const cargarPredefinidos = async () => {
    try {
      setCargando(true);
      await productoService.cargarPredefinidos();
      await seleccion.recargar();
    } catch (err) {
      onError(err.response?.data?.message || 'No se pudieron cargar las tallas y colores.');
    } finally {
      setCargando(false);
    }
  };

  return (
    <>
      {!asignados && (
        <Form.Group className="mb-3" controlId="ajuste-atributo">
          <div className="d-flex justify-content-between align-items-center mb-1">
            <Form.Label className="fs-12 fw-medium mb-0">¿Manejas talla, color u otro atributo?</Form.Label>
            <Button variant="link" size="sm" className="p-0 fs-12 text-decoration-none" onClick={cargarPredefinidos} disabled={cargando}>
              {cargando ? 'Cargando...' : 'Cargar tallas y colores'}
            </Button>
          </div>
          <Form.Select value={atributoId} onChange={(e) => seleccion.elegirAtributo(e.target.value)}>
            <option value="">No, es un solo inventario</option>
            {atributos.map((a) => <option key={a.id} value={String(a.id)}>{a.nombre}</option>)}
          </Form.Select>
        </Form.Group>
      )}
      {grupos.map((g) => (
        <Grupo key={g.id} atributo={g} elegido={elegidos[g.id]} onElegir={(c) => seleccion.elegir(g.id, c)} onCreada={seleccion.recargar} onError={onError} />
      ))}
    </>
  );
};

export default SelectorAtributoStock;
