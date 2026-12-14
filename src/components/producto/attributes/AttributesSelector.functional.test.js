import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { act, useState } from 'react';
import { createFunctionalHarness, deferred, sessionKey } from '../../../test-utils/functionalHarness.js';

let h, AttributesComponentsForm, useProductCatalogs;
const select = () => h.query('select[aria-label="Atributo para asociar al producto"]');
const ids = () => Array.from(select().options, o => o.value).filter(Boolean);
const catalogUrl = '/productos/catalogos?empresa_id=6';

function Form({ show = true, esNuevo = false, initial = {} }) {
  const [formData, setFormData] = useState(initial);
  const updateField = (key, value) => setFormData(prev => ({ ...prev, [key]: value }));
  const { catalogs, setCatalogs } = useProductCatalogs(updateField, { esNuevo });
  return show ? React.createElement(AttributesComponentsForm, {
    formData, updateField, catalogs, setCatalogs,
  }) : null;
}

before(async () => {
  h = await createFunctionalHarness();
  ({ default: AttributesComponentsForm } = await h.load('/src/pages/catalogo/crear-producto/components/AttributesComponentsForm.jsx'));
  ({ useProductCatalogs } = await h.load('/src/components/producto/wizard/useProductCatalogs.js'));
});
beforeEach(t => {
  h.begin(t);
  localStorage.setItem(sessionKey, JSON.stringify({ user: { empresa_id: 6 } }));
});
afterEach(() => h.cleanup());
after(() => h?.close());

async function createAttribute(name) {
  await h.click('+ Nuevo Atributo');
  await h.change('#atributo-nombre', name);
  await h.change('#atributo-componentes', 'Mate, Brillante');
  await h.click('Guardar Atributo');
}

test('lee el catálogo de la empresa, preselecciona el nuevo y conserva sus opciones al volver', async t => {
  const attr = { id: 87, nombre: 'Acabado', genera_variante: true };
  const options = [{ id: 9, atributo_id: 87, nombre: 'Mate' }, { id: 10, atributo_id: 87, nombre: 'Brillante' }];
  const refresh = deferred();
  let reads = 0;
  t.mock.method(h.http, 'get', async () => ++reads === 1 ? { data: { atributos: [] } } : refresh.promise);
  t.mock.method(h.http, 'post', async () => ({ data: { ...attr, componentes: options } }));

  await h.render(React.createElement(Form));
  assert.deepEqual(ids(), []);
  assert.equal(select().disabled, true);
  await createAttribute('Acabado');
  assert.equal(h.http.post.mock.calls[0].arguments[0], '/productos/atributos?empresa_id=6');
  assert.equal(select().value, '87');
  assert.deepEqual(h.http.get.mock.calls.map(c => c.arguments[0]), [catalogUrl, catalogUrl]);

  await act(async () => refresh.resolve({ data: {
    atributos: [attr, { id: 91, nombre: 'Origen' }], atributosComponentes: options,
  } }));
  assert.deepEqual(ids(), ['87', '91']);
  assert.equal(select().value, '87');
  await h.render(React.createElement(Form, { show: false }));
  await h.render(React.createElement(Form));
  assert.deepEqual(ids(), ['87', '91']);
  await h.change(select(), '87');
  await h.click('Asociar Atributo');
  assert.deepEqual(ids(), ['91']);
  assert.match(h.text(), /Atributo: Acabado/);
  assert.match(h.text(), /Mate/);
  assert.match(h.text(), /Brillante/);
  const brillo = () => h.query('[aria-label="Seleccionar Brillante para Acabado"]');
  const obligatorio = () => h.query('#switch-obligatorio-87');
  await h.click(brillo());
  await h.click(obligatorio());
  const requerido = obligatorio().checked;
  await h.click(h.query('[aria-label="Desasociar Acabado"]'));
  assert.deepEqual(ids(), ['87', '91']);
  assert.equal(select().value, '87');
  assert.doesNotMatch(h.text(), /Atributo: Acabado/);
  assert.equal(h.http.delete.mock.callCount(), 0);
  await h.click('Volver a asociar');
  assert.deepEqual(ids(), ['91']);
  assert.equal(brillo().checked, true);
  assert.equal(h.query('[aria-label="Seleccionar Mate para Acabado"]').checked, true);
  assert.equal(obligatorio().checked, requerido);

  await h.click(h.query('[aria-label="Desasociar Acabado"]'));
  t.mock.method(h.http, 'delete', async () => ({ data: { id: 87 } }));
  await h.click(h.query('[aria-label="Eliminar atributo Acabado"]'));
  assert.match(h.text(), /para todos los productos/);
  await h.click('Sí, eliminar');
  assert.deepEqual(ids(), ['91']);
  assert.doesNotMatch(h.text(), /Atributo: Acabado/);
  assert.equal(h.http.delete.mock.calls[0].arguments[0], '/productos/atributos/87?empresa_id=6');
});

test('si falla la recarga conserva el POST y reintenta solo la lectura', async t => {
  const attr = { id: 101, nombre: 'Textura' };
  let reads = 0;
  t.mock.method(h.http, 'get', async () => {
    if (++reads === 2) throw new Error('sin conexión');
    return { data: { atributos: reads === 1 ? [] : [attr] } };
  });
  t.mock.method(h.http, 'post', async () => ({ data: attr }));
  await h.render(React.createElement(Form));
  await createAttribute(attr.nombre);
  assert.equal(select().value, '101');
  await h.click('Reintentar');
  assert.equal(h.http.post.mock.callCount(), 1);
  assert.equal(reads, 3);
  assert.deepEqual(ids(), ['101']);
  assert.equal(document.querySelector('[role="alert"]'), null);
});

test('el catálogo se muestra aunque falle la sugerencia del código de producto', async t => {
  t.mock.method(h.http, 'get', async url => {
    if (url !== catalogUrl) throw new Error('código no disponible');
    return { data: { atributos: [{ id: 70, nombre: 'Capacidad' }] } };
  });
  await h.render(React.createElement(Form, { esNuevo: true }));
  assert.deepEqual(ids(), ['70']);
});

test('una lectura desactualizada no borra el registro confirmado por el servidor', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: { atributos: [] } }));
  t.mock.method(h.http, 'post', async () => ({ data: { id: 120, nombre: 'Dureza' } }));
  await h.render(React.createElement(Form));
  await createAttribute('Dureza');
  assert.equal(select().value, '120');
  assert.match(h.query('[role="alert"]').textContent, /se guardó/);
  await h.click('Reintentar');
  assert.equal(select().value, '120');
  await h.click('Asociar Atributo');
  assert.match(h.text(), /Atributo: Dureza/);
});

test('cancelar conserva el atributo y confirmar lo elimina de la base de datos', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: { atributos: [{ id: 81, nombre: 'Origen' }] } }));
  t.mock.method(h.http, 'delete', async () => ({ data: { id: 81 } }));
  await h.render(React.createElement(Form));
  const remove = h.query('[aria-label="Eliminar atributo Origen"]');
  await h.click(remove);
  await h.click('Cancelar');
  assert.equal(h.http.delete.mock.callCount(), 0);
  assert.deepEqual(ids(), ['81']);
  await h.click(remove);
  await h.click('Sí, eliminar');
  assert.equal(h.http.delete.mock.calls[0].arguments[0], '/productos/atributos/81?empresa_id=6');
  assert.deepEqual(ids(), []);
});

test('un error de eliminación conserva el atributo y explica la causa', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: { atributos: [{ id: 81, nombre: 'Origen' }] } }));
  t.mock.method(h.http, 'delete', async () => { throw { response: { data: { message: 'El atributo está en uso' } } }; });
  await h.render(React.createElement(Form));
  await h.click(h.query('[aria-label="Eliminar atributo Origen"]'));
  await h.click('Sí, eliminar');
  assert.match(h.text(), /El atributo está en uso/);
  assert.deepEqual(ids(), ['81']);
});

test('editar el nombre lo guarda en la base de datos y lo actualiza en la lista', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: { atributos: [{ id: 9, nombre: 'talla' }] } }));
  t.mock.method(h.http, 'patch', async () => ({ data: { id: 9, nombre: 'Talla' } }));
  await h.render(React.createElement(Form));
  await h.click(h.query('[aria-label="Editar atributo talla"]'));
  await h.change('#atributo-editar-nombre', 'Talla');
  await h.click('Guardar Cambios');
  assert.deepEqual(h.http.patch.mock.calls[0].arguments, ['/productos/atributos/9?empresa_id=6', { nombre: 'Talla' }]);
  assert.ok(h.query('[aria-label="Editar atributo Talla"]'));
});

test('al reabrir el producto permite recuperar solo las opciones que se habían marcado', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: {
    atributos: [{ id: 87, nombre: 'Acabado' }],
    atributosComponentes: [{ id: 9, atributo_id: 87, nombre: 'Mate' }, { id: 10, atributo_id: 87, nombre: 'Brillante' }],
  } }));
  await h.render(React.createElement(Form, { initial: {
    atributos_desasociados: [{ id_atributo: 87, obligatorio: true, componentes_seleccionados: [10] }],
  } }));
  await h.change(select(), '87');
  await h.click('Volver a asociar');
  assert.deepEqual(ids(), []);
  assert.equal(h.query('[aria-label="Seleccionar Mate para Acabado"]').checked, false);
  assert.equal(h.query('[aria-label="Seleccionar Brillante para Acabado"]').checked, true);
  assert.equal(h.query('#switch-obligatorio-87').checked, true);
  assert.equal(h.http.post.mock.callCount(), 0);
});
