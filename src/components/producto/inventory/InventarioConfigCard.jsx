import React, { useState } from 'react';
import { Alert, Button, Card, Row, Col, Form } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import ModalNuevoCatalogo from './ModalNuevoCatalogo';

const Encabezado = ({ campo, texto, onNuevo }) => (
  <div className="d-flex justify-content-between align-items-center mb-1">
    <Form.Label htmlFor={campo} className="fw-semibold fs-13 mb-0">{texto}</Form.Label>
    <Button variant="link" size="sm" className="p-0 text-decoration-none fs-12" onClick={onNuevo} aria-label={`Crear ${texto.toLowerCase()}`}>
      + Nuevo
    </Button>
  </div>
);

const InventarioConfigCard = ({
  formData,
  updateField,
  inventoryTypesCatalog = [],
  measuresCatalog = [],
  errors = {},
  catalogo,
}) => {
  const [nuevo, setNuevo] = useState(null);
  const faltanDatos = !inventoryTypesCatalog.length || !measuresCatalog.length;

  React.useEffect(() => {
    if (!formData.medida_id && measuresCatalog.length > 0) {
      const defaultMeasure = measuresCatalog.find(m => String(m.codigo) === '94') || measuresCatalog[0];
      if (defaultMeasure) {
        updateField('medida_id', String(defaultMeasure.id));
      }
    }
  }, [measuresCatalog, formData.medida_id, updateField]);

  return (
    <Card className="border shadow-none mb-4 rounded-3">
      <Card.Header className="bg-body-tertiary py-3 border-bottom d-flex align-items-center justify-content-between">
        <div className="d-flex align-items-center gap-2">
          <IconifyIcon icon="bx:box" className="fs-20 text-primary" />
          <h5 className="card-title mb-0">Control y Configuración de Inventario</h5>
        </div>
        <Form.Check
          type="switch"
          id="maneja-inventario-switch"
          label={formData.maneja_inventario ? 'Control de existencias activo' : 'Sin control de existencias'}
          checked={!!formData.maneja_inventario}
          onChange={e => updateField('maneja_inventario', e.target.checked)}
          className="fw-semibold text-primary"
        />
      </Card.Header>
      <Card.Body className="p-4">
        {catalogo?.aviso && (
          <Alert variant={catalogo.aviso.variant} dismissible onClose={catalogo.cerrarAviso} className="py-2 fs-13">
            {catalogo.aviso.texto}
          </Alert>
        )}
        {/* {catalogo && (
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
            <span className="text-muted fs-13">
              {faltanDatos ? 'Tu empresa aún no tiene todos los datos. Créalos o carga los predefinidos.' : 'Puedes crear tus propios datos o completar con los predefinidos.'}
            </span>
            <Button variant={faltanDatos ? 'primary' : 'outline-primary'} size="sm" onClick={catalogo.cargarPredefinidos} disabled={catalogo.cargando}>
              <IconifyIcon icon="bx:download" className="me-1" />
              {catalogo.cargando ? 'Cargando...' : 'Cargar datos predefinidos'}
            </Button>
          </div>
        )}*/}
        <Row className="g-3">
          <Col md={6}>
            <Form.Group controlId="producto-tipo-inventario">
              <Encabezado campo="producto-tipo-inventario" texto="Tipo de Inventario" onNuevo={() => setNuevo('tipo')} />
              <Form.Select
                value={formData.tipo_inventario_id || ''}
                onChange={e => updateField('tipo_inventario_id', e.target.value)}
                disabled={!formData.maneja_inventario}
              >
                <option value="">-- Seleccionar tipo de inventario --</option>
                {inventoryTypesCatalog.map(t => (
                  <option key={t.id} value={t.id}>{t.nombre}</option>
                ))}
              </Form.Select>
              <Form.Text className="text-muted fs-12">
                Clasificación operativa según DOC 02 (mercancía para venta, consumo, servicio).
              </Form.Text>
            </Form.Group>
          </Col>

          <Col md={6}>
            <Form.Group controlId="producto-unidad-medida">
              <Encabezado campo="producto-unidad-medida" texto="Unidad de Medida" onNuevo={() => setNuevo('medida')} />
              <Form.Select
                value={formData.medida_id || ''}
                onChange={e => updateField('medida_id', e.target.value)}
              >
                <option value="">-- Seleccionar unidad de medida --</option>
                {measuresCatalog.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.nombre?.replace(/\s*\(\s*94\s*-\s*DIAN\s*\)/gi, '').trim() || m.nombre}
                  </option>
                ))}
              </Form.Select>
              <Form.Text className="text-muted fs-12">
                Unidad base para transacciones comerciales.
              </Form.Text>
            </Form.Group>
          </Col>

          <Col md={4}>
            <Form.Group controlId="producto-existencias-minimas">
              <Form.Label className="fw-semibold fs-13">Existencias mínimas</Form.Label>
              <Form.Control
                type="number"
                min="0"
                isInvalid={!!errors?.stock_minimo}
                value={formData.stock_minimo ?? 0}
                onChange={e => {
                  const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                  updateField('stock_minimo', val);
                  if (formData.stock_maximo != null && val > formData.stock_maximo) {
                    updateField('stock_maximo', val);
                  }
                }}
                disabled={!formData.maneja_inventario}
              />
              {errors?.stock_minimo ? (
                <Form.Control.Feedback type="invalid" className="d-block fs-11">
                  {errors.stock_minimo}
                </Form.Control.Feedback>
              ) : (
                <Form.Text className="text-muted fs-12">Alerta de reposición.</Form.Text>
              )}
            </Form.Group>
          </Col>

          <Col md={4}>
            <Form.Group controlId="producto-existencias-maximas">
              <Form.Label className="fw-semibold fs-13">Existencias máximas</Form.Label>
              <Form.Control
                type="number"
                min="0"
                isInvalid={!!errors?.stock_maximo}
                value={formData.stock_maximo ?? 0}
                onChange={e => updateField('stock_maximo', Math.max(0, parseInt(e.target.value, 10) || 0))}
                disabled={!formData.maneja_inventario}
              />
              {errors?.stock_maximo ? (
                <Form.Control.Feedback type="invalid" className="d-block fs-11">
                  {errors.stock_maximo}
                </Form.Control.Feedback>
              ) : (
                <Form.Text className="text-muted fs-12">Capacidad sugerida (&ge; mínimo).</Form.Text>
              )}
            </Form.Group>
          </Col>

          <Col md={4}>
            <Form.Group controlId="producto-presentacion-fisica">
              <Form.Label className="fw-semibold fs-13">Presentación Física</Form.Label>
              <Form.Control
                type="text"
                placeholder="Ej: Caja x 24 unidades, Galón, Bulto 50kg"
                value={formData.presentacion || ''}
                onChange={e => updateField('presentacion', e.target.value)}
              />
              <Form.Text className="text-muted fs-12">Descripción manual del empaque.</Form.Text>
            </Form.Group>
          </Col>
        </Row>
      </Card.Body>
      {nuevo && (
        <ModalNuevoCatalogo
          tipo={nuevo}
          onCerrar={() => setNuevo(null)}
          onCreado={(creado) => {
            catalogo?.agregar(nuevo === 'medida' ? 'medidas' : 'tiposInventario', creado);
            updateField(nuevo === 'medida' ? 'medida_id' : 'tipo_inventario_id', String(creado.id));
          }}
        />
      )}
    </Card>
  );
};

export default InventarioConfigCard;
