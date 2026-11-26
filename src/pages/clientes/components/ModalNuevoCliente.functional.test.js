import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createFunctionalHarness, deferred } from '../../../test-utils/functionalHarness.js';

let h;
let ModalNuevoCliente;
let saved;
let hidden;
const departments = [{ id: 1, nombre: 'Risaralda' }, { id: 2, nombre: 'Caldas' }];
const cities = { 1: [{ id: 10, nombre: 'Pereira' }], 2: [{ id: 20, nombre: 'Manizales' }] };
const field = (placeholder) => h.query(`input[placeholder="${placeholder}"]`);
const fill = (placeholder, value) => h.change(field(placeholder), value);
const selects = () => [...document.querySelectorAll('select')];
const mount = (props = {}) => h.render(React.createElement(ModalNuevoCliente, {
  show: true, onHide: () => { hidden += 1; }, onSave: (value) => saved.push(value), ...props,
}));
const minimum = async () => {
  await fill('Ej: Carlos Alberto', '  Ana María  ');
  await fill('Ej: 573123456789', '  573001112233  ');
};

before(async () => {
  h = await createFunctionalHarness();
  ({ default: ModalNuevoCliente } = await h.load('/src/pages/clientes/components/ModalNuevoCliente.jsx'));
});
beforeEach((t) => {
  h.begin(t); saved = []; hidden = 0;
  t.mock.method(h.http, 'get', async (url) => {
    if (url === '/productos/departamentos') return { data: departments };
    const dep = new URL(url, 'http://localhost').searchParams.get('departamento_id');
    assert.equal(url, `/productos/ciudades?departamento_id=${dep}`);
    return { data: cities[dep] };
  });
});
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('valida nombre y WhatsApp antes de intentar persistir un cliente natural', async () => {
  await mount();
  await h.click('Guardar Cliente');
  assert.match(h.query('[role="alert"]').textContent, /ingresa el nombre del cliente/);
  await fill('Ej: Carlos Alberto', '   ');
  await h.click('Guardar Cliente');
  assert.match(h.query('[role="alert"]').textContent, /ingresa el nombre del cliente/);
  await fill('Ej: Carlos Alberto', 'Ana');
  await h.click('Guardar Cliente');
  assert.match(h.query('[role="alert"]').textContent, /ingresa el número de WhatsApp/);
  assert.equal(h.http.post.mock.callCount(), 0);
  assert.deepEqual(saved, []);
  assert.equal(hidden, 0);
});

test('crear natural normaliza espacios/nulls y entrega el cliente retornado solo al confirmar', async (t) => {
  const pending = deferred();
  const created = { id: 99, nombre: 'Ana María', whatsapp: '573001112233' };
  t.mock.method(h.http, 'post', () => pending.promise);
  await mount();
  await minimum();
  await fill('Ej: Pérez Gómez', '  López  ');
  await fill('cliente@ejemplo.com', '  ana@example.com  ');
  await fill('Ej: Carrera 7 # 14-25, Barrio Centro', '  Calle 1  ');
  await h.click('Guardar Cliente');
  assert.equal(h.button('Guardar Cliente').disabled, true);
  assert.equal(h.button('Cancelar').disabled, true);
  assert.deepEqual(saved, []);
  assert.equal(hidden, 0);
  assert.deepEqual(h.http.post.mock.calls[0].arguments, ['/clientes?empresa_id=1', {
    tipo_persona: 'natural', nombre: 'Ana María', apellido: 'López', razon_social: null,
    tipo_documento: 'CC', numero_documento: null, digito_verificacion: null,
    whatsapp: '573001112233', telefono: null, email: 'ana@example.com',
    id_departamento: null, id_ciudad: null, departamento: null, ciudad: null, direccion: 'Calle 1',
  }]);
  await h.click('Guardar Cliente');
  assert.equal(h.http.post.mock.callCount(), 1);
  await act(async () => pending.resolve({ data: created }));
  assert.deepEqual(saved, [created]);
  assert.equal(hidden, 1);
  assert.equal(h.button('Guardar Cliente').disabled, false);
});

test('jurídica requiere razón social, oculta nombres y calcula DV del NIT antes de crear', async (t) => {
  t.mock.method(h.http, 'post', async () => ({ data: { id: 100 } }));
  await mount();
  await h.click(h.query('#cliente-juridica'));
  assert.equal(document.querySelector('input[placeholder="Ej: Carlos Alberto"]'), null);
  await h.click('Guardar Cliente');
  assert.match(h.query('[role="alert"]').textContent, /ingresa la razón social/);
  await fill('Ej: Constructora del Eje S.A.S.', '  Mi Empresa SAS  ');
  await fill('Ej: 573123456789', '573001112233');
  await h.change(selects()[0], 'NIT');
  await fill('Ej: 1088123456', 'abc900123456');
  assert.equal(field('Ej: 1088123456').value, '900123456');
  assert.equal(field('DV').readOnly, true);
  assert.equal(field('DV').value, '8');
  await h.click('Guardar Cliente');
  const payload = h.http.post.mock.calls[0].arguments[1];
  assert.equal(payload.tipo_persona, 'juridica');
  assert.equal(payload.razon_social, 'Mi Empresa SAS');
  assert.equal(payload.nombre, null);
  assert.equal(payload.apellido, null);
  assert.equal(payload.numero_documento, '900123456');
  assert.equal(payload.digito_verificacion, '8');
  assert.deepEqual(saved, [{ id: 100 }]);
});

test('catálogos dependientes cargan ciudades y al cambiar departamento limpian la selección', async (t) => {
  t.mock.method(h.http, 'post', async () => ({ data: { id: 101 } }));
  await mount();
  assert.equal(selects()[2].disabled, true);
  assert.match(selects()[1].textContent, /Risaralda/);
  await h.change(selects()[1], '1');
  assert.equal(selects()[2].disabled, false);
  assert.match(selects()[2].textContent, /Pereira/);
  await h.change(selects()[2], '10');
  await h.change(selects()[1], '2');
  assert.equal(selects()[2].value, '');
  assert.doesNotMatch(selects()[2].textContent, /Pereira/);
  await h.change(selects()[2], '20');
  await minimum();
  await h.click('Guardar Cliente');
  const payload = h.http.post.mock.calls[0].arguments[1];
  assert.equal(payload.id_departamento, 2);
  assert.equal(payload.id_ciudad, 20);
  assert.equal(payload.departamento, 'Caldas');
  assert.equal(payload.ciudad, 'Manizales');
  assert.deepEqual(h.http.get.mock.calls.map((call) => call.arguments[0]), [
    '/productos/departamentos', '/productos/ciudades?departamento_id=1', '/productos/ciudades?departamento_id=2',
  ]);
});

test('fallo de catálogos deja formulario utilizable y permite creación sin geografía', async (t) => {
  t.mock.method(h.http, 'get', async () => { throw new Error('Catálogo no disponible'); });
  t.mock.method(h.http, 'post', async () => ({ data: { id: 102 } }));
  await mount();
  assert.equal(selects()[1].options.length, 1);
  assert.equal(selects()[2].disabled, true);
  await minimum();
  await h.click('Guardar Cliente');
  assert.deepEqual(saved, [{ id: 102 }]);
  assert.equal(h.http.post.mock.calls[0].arguments[1].id_ciudad, null);
});

test('backend rechaza creación sin cerrar ni perder datos; reintento puede completarla', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(h.http, 'post', async () => { throw { response: { data: { message: ['WhatsApp ya registrado'] } } }; });
  await mount();
  await minimum();
  await h.click('Guardar Cliente');
  assert.match(h.query('[role="alert"]').textContent, /WhatsApp ya registrado/);
  assert.equal(field('Ej: Carlos Alberto').value, '  Ana María  ');
  assert.equal(hidden, 0);
  assert.deepEqual(saved, []);
  assert.equal(h.button('Guardar Cliente').disabled, false);
  t.mock.method(h.http, 'post', async () => ({ data: { id: 103 } }));
  await h.click('Guardar Cliente');
  assert.equal(document.querySelector('[role="alert"]'), null);
  assert.deepEqual(saved, [{ id: 103 }]);
  assert.equal(hidden, 1);
});

test('reabrir limpia formulario y error, y vuelve a pedir departamentos', async () => {
  await mount();
  await fill('Ej: Carlos Alberto', 'Nombre sin guardar');
  await h.click('Guardar Cliente');
  await mount({ show: false });
  await mount();
  assert.equal(field('Ej: Carlos Alberto').value, '');
  assert.equal(document.querySelector('[role="alert"]'), null);
  assert.equal(h.query('#cliente-natural').checked, true);
  assert.equal(h.http.get.mock.callCount(), 2);
});

test('cancelar no crea el cliente aunque existan cambios pendientes', async () => {
  await mount();
  await minimum();
  await h.click('Cancelar');
  assert.equal(hidden, 1);
  assert.deepEqual(saved, []);
  assert.equal(h.http.post.mock.callCount(), 0);
});
