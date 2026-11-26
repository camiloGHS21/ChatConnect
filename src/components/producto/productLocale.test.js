import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getProductErrorMessage } from './productErrorMessage.js';
import { localizeProductQuill } from './general/productQuillLocale.js';
import { validateStep3 } from './wizard/productValidation.js';

const node = (classes = [], value = '') => ({
  value,
  dataset: { value },
  attributes: {},
  classList: { contains: (name) => classes.includes(name) },
  setAttribute(name, text) { this.attributes[name] = text; },
});

const toolbarFixture = () => {
  const buttons = [node(['ql-bold']), node(['ql-list'], 'ordered'), node(['ql-list'], 'bullet')];
  const label = node([], '2');
  const items = [node([], ''), node([], '1'), node([], '2'), node([], '3')];
  const picker = node(['ql-picker', 'ql-header']);
  picker.querySelector = () => label;
  picker.querySelectorAll = () => items;
  const toolbar = node();
  toolbar.querySelectorAll = (selector) => {
    if (selector === 'button') return buttons;
    if (selector === '.ql-picker') return [picker];
    throw new Error(`Selector fuera de la interfaz: ${selector}`);
  };
  return { toolbar, buttons, label, items };
};

const tooltipFixture = (editing = false, mode = 'link') => {
  const tooltip = node(editing ? ['ql-editing'] : []);
  tooltip.dataset.mode = mode;
  const elements = { input: node(), '.ql-action': node(), '.ql-remove': node(), '.ql-preview': node() };
  tooltip.querySelector = (selector) => elements[selector];
  return { tooltip, elements };
};

test('Quill traduce herramientas, listas y encabezados sin modificar sus valores', () => {
  const { toolbar, buttons, label, items } = toolbarFixture();
  localizeProductQuill(toolbar, null);
  assert.equal(buttons[0].attributes['aria-label'], 'Negrita');
  assert.equal(buttons[1].attributes.title, 'Lista numerada');
  assert.equal(buttons[2].attributes.title, 'Lista con viñetas');
  assert.equal(buttons[1].value, 'ordered');
  assert.equal(label.dataset.value, '2');
  assert.match(label.attributes['aria-label'], /Encabezado 2/);
  assert.equal(items[0].attributes.title, 'Texto normal');
  assert.deepEqual(items.map(item => item.dataset.value), ['', '1', '2', '3']);
});

test('Quill actualiza el nombre del encabezado al cambiar la selección', () => {
  const { toolbar, label } = toolbarFixture();
  localizeProductQuill(toolbar, null);
  label.dataset.value = '3';
  localizeProductQuill(toolbar, null);
  assert.match(label.attributes['aria-label'], /Encabezado 3/);
});

test('El enlace distingue editar de guardar y permite acceso por teclado', () => {
  for (const editing of [false, true]) {
    const { tooltip, elements } = tooltipFixture(editing);
    localizeProductQuill(null, tooltip);
    assert.equal(elements['.ql-action'].attributes['aria-label'], editing ? 'Guardar' : 'Editar enlace');
    assert.equal(elements['.ql-remove'].attributes.title, 'Eliminar enlace');
    assert.equal(elements['.ql-action'].attributes.tabindex, '0');
    assert.equal(elements.input.attributes.placeholder, 'https://ejemplo.com');
  }
});

test('Los modos de vídeo y fórmula conservan los identificadores de Quill', () => {
  for (const [mode, placeholder] of [['video', 'URL del vídeo'], ['formula', 'e=mc^2']]) {
    const { tooltip, elements } = tooltipFixture(true, mode);
    localizeProductQuill(null, tooltip);
    assert.equal(tooltip.dataset.mode, mode);
    assert.equal(elements.input.attributes.placeholder, placeholder);
  }
});

test('Errores técnicos o de validación externos nunca se presentan en inglés', () => {
  const fallback = 'No se pudo guardar el producto.';
  assert.match(getProductErrorMessage({ message: 'Network Error' }, fallback), /conectar con el servidor/);
  assert.equal(getProductErrorMessage({ response: { status: 400, data: { message: ['name must be a string'] } } }, fallback), fallback);
  assert.match(getProductErrorMessage({ code: 'ERR_NETWORK' }, fallback), /conectar con el servidor/);
  assert.match(getProductErrorMessage({ code: 'ECONNABORTED' }, fallback), /tiempo de espera/);
  for (const status of [401, 403, 409, 413, 429, 500]) {
    const message = getProductErrorMessage({ response: { status } }, fallback);
    assert.equal(typeof message, 'string');
    assert.ok(message.length > 0);
    assert.doesNotMatch(message, /Network Error|Request failed|Internal Server Error/);
  }
});

test('Conserva literalmente detalles del servidor en español, independientemente del estado HTTP', () => {
  const fallback = 'No se pudo guardar el producto.';
  const messages = [
    'No se puede desactivar el producto porque tiene pedidos pendientes.',
    'La referencia ABC-123 pertenece a otro proveedor.',
    'Inventario insuficiente',
    'SKU duplicado',
    'Credenciales incorrectas',
    'Permisos insuficientes',
    'Solicitud rechazada',
    'Datos incompletos',
    'El servicio de Meta rechazó la referencia DW-DCD996B.',
  ];
  for (const status of [400, 401, 403, 409, 500, 503]) {
    for (const message of messages) {
      const error = { response: { status, data: { message } }, message: 'Request failed with status code ' + status };
      assert.equal(getProductErrorMessage(error, fallback), message);
    }
  }
});

test('Conserva todos los mensajes españoles de un array y no modifica los datos recibidos', () => {
  const messages = ['El nombre debe tener al menos 3 caracteres.', 'La categoría es obligatoria.', 'El SKU PRD-001 ya existe.'];
  const error = { response: { status: 400, data: { message: messages } } };
  const original = structuredClone(error);
  assert.equal(getProductErrorMessage(error, 'No se pudo guardar.'), messages.join('\n'));
  assert.deepEqual(error, original);
});

test('Conserva la validación propia en español y prioriza el detalle del servidor', () => {
  const ownMessage = 'Debes seleccionar una categoría principal.';
  assert.equal(getProductErrorMessage(new Error(ownMessage), 'No se pudo guardar.'), ownMessage);
  const error = { message: ownMessage, response: { data: { message: 'El producto tiene movimientos pendientes.' } } };
  assert.equal(getProductErrorMessage(error, 'No se pudo guardar.'), error.response.data.message);
  error.response.data.message = 'Bad Request';
  assert.equal(getProductErrorMessage(error, 'No se pudo guardar.'), ownMessage);
});

test('Un array mixto no oculta detalles españoles ni expone inglés técnico desconocido', () => {
  const error = { response: { data: { message: ['La referencia está bloqueada.', 'name must be a string', null, 123] } } };
  assert.equal(getProductErrorMessage(error, 'No se pudo guardar.'), 'La referencia está bloqueada.');
});

test('Traduce los errores de transporte conocidos sin inferir errores de negocio', () => {
  const fallback = 'No se pudo guardar.';
  for (const error of [{ code: 'ERR_NETWORK' }, { message: 'Network Error' }, { message: 'Failed to fetch' }, { message: 'Network request failed' }]) {
    assert.match(getProductErrorMessage(error, fallback), /conectar con el servidor/);
  }
  for (const error of [{ code: 'ECONNABORTED' }, { code: 'ETIMEDOUT' }, { message: 'timeout of 10000ms exceeded' }]) {
    assert.match(getProductErrorMessage(error, fallback), /tiempo de espera/);
  }
  for (const error of [{ code: 'ERR_CANCELED' }, { message: 'canceled' }, { message: 'Request aborted' }]) {
    assert.equal(getProductErrorMessage(error, fallback), 'La solicitud fue cancelada.');
  }
});

test('Los estados HTTP usan causas genéricas: ni duplicado, ni sesión caducada, ni indisponibilidad', () => {
  const fallback = 'No se pudo guardar.';
  const conflict = getProductErrorMessage({ response: { status: 409 } }, fallback);
  assert.match(conflict, /conflicto/);
  assert.doesNotMatch(conflict, /duplicad|ya existe/i);
  const authentication = getProductErrorMessage({ response: { status: 401 } }, fallback);
  assert.match(authentication, /autenticación/);
  assert.doesNotMatch(authentication, /caduc|expir/i);
  for (const status of [500, 502, 503, 504]) {
    const message = getProductErrorMessage({ response: { status } }, fallback);
    assert.match(message, /error en el servidor/);
    assert.doesNotMatch(message, /no est[aá] disponible|indisponib|conexi[oó]n|duplicad/i);
  }
});

test('Usa el fallback para inglés técnico desconocido, mensajes vacíos o datos no textuales', () => {
  const fallback = 'No se pudo guardar.';
  for (const error of [undefined, null, {}, { message: '' }, { message: 'Invalid product state' }, { message: 'nombre must be a string' }, { message: 'categoría must not be empty' }, { response: { data: { message: 'duplicate key value violates unique constraint' } } }, { response: { data: { message: ['name must be a string', null, {}] } } }]) {
    assert.equal(getProductErrorMessage(error, fallback), fallback);
  }
});

test('La validación usa existencias y conserva las claves del contrato', () => {
  const result = validateStep3({ maneja_inventario: true, stock_minimo: 5, stock_maximo: 2 });
  assert.equal(result.isValid, false);
  assert.match(result.errors.stock_maximo, /existencias máximas/);
  assert.doesNotMatch(result.message, /stock/i);
});

test('El CSS español cubre pseudoelementos de Quill y conserva el tema', () => {
  const css = readFileSync(new URL('./general/product-quill.css', import.meta.url), 'utf8');
  for (const text of ['Texto normal', 'Encabezado 1', 'Encabezado 6', 'Sin remates', 'Monoespaciada', 'Pequeño', 'Muy grande', 'Visitar URL:', 'Editar', 'Eliminar', 'Guardar', 'Introducir enlace:', 'Introducir fórmula:', 'Introducir vídeo:']) {
    assert.ok(css.includes(`content: '${text}'`), text);
  }
  assert.ok(css.includes('var(--bs-body-bg)'));
  assert.ok(css.includes('.ql-stroke:not(.ql-color-label)'));
  assert.ok(css.includes('outline: 2px solid var(--bs-primary) !important'));
});
