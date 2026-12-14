import test from 'node:test';
import assert from 'node:assert/strict';
import getInitialProductState, { getInitialProductState as estadoInicial } from './initialProductState.js';
import { validateAllProductData } from './productValidation.js';

test('Expone el estado inicial como export nombrado y como export por defecto', () => {
  assert.equal(typeof estadoInicial, 'function');
  assert.equal(getInitialProductState, estadoInicial);
});

test('Usa el código interno recibido y lo deja vacío por defecto', () => {
  assert.equal(estadoInicial('PRD-0042').codigo_interno, 'PRD-0042');
  assert.equal(estadoInicial('').codigo_interno, '');
  assert.equal(estadoInicial().codigo_interno, '');
});

test('Devuelve una instancia nueva e independiente en cada llamada', () => {
  const primero = estadoInicial('PRD-0001');
  const segundo = estadoInicial('PRD-0001');

  assert.notEqual(primero, segundo);
  for (const clave of ['imagenes', 'impuestos_compra', 'impuestos_venta', 'listas_precios', 'retenciones', 'variantes', 'atributos_asignados', 'referencias', 'codigos_barras', 'proveedores', 'etiquetas']) {
    assert.notEqual(primero[clave], segundo[clave], clave);
  }

  primero.imagenes.push({ id: 99 });
  primero.variantes.push({ sku: 'X' });

  assert.deepEqual(segundo.imagenes, []);
  assert.deepEqual(segundo.variantes, []);
});

test('Incluye las secciones del asistente con los tipos esperados', () => {
  const estado = estadoInicial('PRD-0001');
  const secciones = {
    codigo_interno: 'string',
    nombre: 'string',
    referencia: 'string',
    categoria_id: 'string',
    descripcion_corta: 'string',
    descripcion_larga: 'string',
    estado_producto: 'string',
    estado_publicacion: 'string',
    costo_base: 'number',
    precio_base: 'number',
    utilidad_valor: 'number',
    ganancia_final: 'number',
    utilidad_bruta: 'number',
    utilidad_porcentaje: 'number',
    maneja_inventario: 'boolean',
    tipo_inventario_id: 'string',
    stock_minimo: 'number',
    stock_maximo: 'number',
    existencia_inicial: 'number',
    titulo_seo: 'string',
    slug: 'string',
    descripcion_seo: 'string',
    palabras_clave: 'string',
    indexable: 'boolean',
  };

  for (const [clave, tipo] of Object.entries(secciones)) {
    assert.equal(typeof estado[clave], tipo, clave);
  }

  for (const clave of ['impuestos_compra', 'impuestos_venta', 'listas_precios', 'retenciones', 'referencias', 'codigos_barras', 'proveedores', 'atributos_asignados', 'variantes', 'imagenes', 'etiquetas']) {
    assert.ok(Array.isArray(estado[clave]), clave);
  }

  assert.equal(estado.maneja_inventario, true);
  assert.equal(estado.indexable, true);
  assert.deepEqual(estado.retenciones, []);
});

test('Un producto nuevo no trae textos de ejemplo', () => {
  const { codigo_interno: codigo, estado_producto: estado, estado_publicacion: publicacion, borrador_id, ...resto } = estadoInicial('PRD-0001');

  assert.equal(codigo, 'PRD-0001');
  assert.match(borrador_id, /^[a-f0-9-]{36}$/);
  assert.notEqual(borrador_id, estadoInicial().borrador_id);
  assert.equal(estado, 'activo');
  assert.equal(publicacion, 'publicado');
  for (const [clave, valor] of Object.entries(resto)) {
    if (typeof valor === 'string') assert.equal(valor, '', clave);
  }
});

test('Un producto nuevo no trae listas, imágenes ni variantes simuladas', () => {
  for (const [clave, valor] of Object.entries(estadoInicial())) {
    if (Array.isArray(valor)) assert.deepEqual(valor, [], clave);
  }
});

test('Costos, precios y existencias empiezan en cero', () => {
  for (const [clave, valor] of Object.entries(estadoInicial())) {
    if (typeof valor === 'number') assert.equal(valor, 0, clave);
  }
});

test('El asistente pide nombre, categoría y precio antes de guardar', () => {
  const vacio = validateAllProductData(estadoInicial('PRD-0001'));
  assert.equal(vacio.isValid, false);
  assert.equal(vacio.firstInvalidStep, 1);
  assert.deepEqual(Object.keys(vacio.errors).sort(), ['categoria_id', 'nombre']);

  const sinPrecio = validateAllProductData({ ...estadoInicial('PRD-0001'), nombre: 'Martillo', categoria_id: 1 });
  assert.equal(sinPrecio.firstInvalidStep, 2);

  const completo = validateAllProductData({ ...estadoInicial('PRD-0001'), nombre: 'Martillo', categoria_id: 1, precio_base: 1000 });
  assert.deepEqual(completo, { isValid: true, firstInvalidStep: null, errors: {}, message: null });
});
