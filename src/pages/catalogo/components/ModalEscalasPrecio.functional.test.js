import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createFunctionalHarness, sessionKey } from '../../../test-utils/functionalHarness.js';

let h;
let Modal;
let helpers;
let guardados;
let existentes;

const LISTAS = [{ id: 1, nombre: 'Minorista' }, { id: 2, nombre: 'Mayorista' }];
const PRODUCTO = { id: 5, name: 'Taladro Percutor' };
const ESCALA = { id: 9, lista_precio_id: 1, nombre_lista: 'Minorista', cantidad_minima: 1, cantidad_maxima: 9, precio: 1000, fecha_inicio: null, fecha_fin: null, activo: true };

const mount = async () => {
  document.cookie = `${sessionKey}=${encodeURIComponent(JSON.stringify({ token: 't', user: { id: 1, empresa_id: 4, rol: 'administrador' }, empresa: { id: 4 } }))}; path=/`;
  await h.render(h.wrap(React.createElement(Modal, { producto: PRODUCTO, onHide: () => {} }), { route: '/catalogo' }));
};
const q = (aria) => document.querySelector(`[aria-label="${aria}"]`);

before(async () => {
  h = await createFunctionalHarness();
  ({ default: Modal } = await h.load('/src/pages/catalogo/components/ModalEscalasPrecio.jsx'));
  helpers = await h.load('/src/pages/catalogo/hooks/useEscalasPrecio.js');
});
beforeEach((t) => {
  h.begin(t);
  guardados = [];
  existentes = [structuredClone(ESCALA)];
  t.mock.method(h.http, 'get', async (url) => {
    if (url === '/escalas-precio/producto/5') return { data: structuredClone(existentes) };
    if (url.startsWith('/productos/catalogos')) return { data: { listasPrecios: LISTAS } };
    if (url.startsWith('/escalas-precio/producto/5/calcular')) {
      const p = new URLSearchParams(url.split('?')[1]);
      return { data: Number(p.get('cantidad')) >= 10 ? { precio: 900, origen: 'escala', moneda: 'COP' } : { precio: 1200, origen: 'producto', moneda: 'COP' } };
    }
    assert.fail(`Unexpected GET ${url}`);
  });
  t.mock.method(h.http, 'put', async (url, body) => {
    guardados.push({ url, body });
    return { data: body.escalas.map((e, i) => ({ id: i + 1, ...e, cantidad_maxima: e.cantidad_maxima, activo: e.activo })) };
  });
});
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('carga las escalas existentes y las listas de precio del producto', async () => {
  await mount();
  assert.match(h.text(), /Escalas de precio — Taladro Percutor/);
  assert.equal(q('Lista de la escala 1').value, '1');
  assert.equal(q('Desde de la escala 1').value, '1');
  assert.equal(q('Hasta de la escala 1').value, '9');
  assert.equal(q('Precio de la escala 1').value, '1000');
});

test('agrega una escala «en adelante» y guarda con números, moneda COP y sin tope', async () => {
  await mount();
  await h.click('Agregar escala');
  await h.change(q('Desde de la escala 2'), '10');
  await h.change(q('Precio de la escala 2'), '900');
  await h.click('Guardar escalas');
  assert.equal(guardados.length, 1);
  assert.equal(guardados[0].url, '/escalas-precio/producto/5');
  assert.deepEqual(guardados[0].body.escalas[0], { lista_precio_id: 1, cantidad_minima: 1, cantidad_maxima: 9, precio: 1000, moneda: 'COP', fecha_inicio: null, fecha_fin: null, activo: true });
  assert.deepEqual(guardados[0].body.escalas[1], { lista_precio_id: 1, cantidad_minima: 10, cantidad_maxima: null, precio: 900, moneda: 'COP', fecha_inicio: null, fecha_fin: null, activo: true });
  assert.match(h.text(), /Escalas guardadas/);
});

test('quitar todas las escalas y guardar envía una lista vacía', async () => {
  await mount();
  await h.click('Quitar');
  assert.match(h.text(), /Sin escalas/);
  await h.click('Guardar escalas');
  assert.deepEqual(guardados[0].body, { escalas: [] });
});

test('la vigencia termina al final del día elegido y empieza al comienzo', async () => {
  await mount();
  await h.change(q('Vigente desde de la escala 1'), '2026-12-01');
  await h.change(q('Vigente hasta de la escala 1'), '2026-12-31');
  await h.click('Guardar escalas');
  const [e] = guardados[0].body.escalas;
  assert.equal(new Date(e.fecha_inicio).getHours(), 0);
  assert.equal(new Date(e.fecha_fin).getHours(), 23);
  assert.equal(helpers.aFechaInput(e.fecha_fin), '2026-12-31');
  assert.equal(helpers.aFechaInput(e.fecha_inicio), '2026-12-01');
});

test('muestra el error del servidor (p. ej. escalas que se cruzan) y conserva lo editado', async (t) => {
  t.mock.method(h.http, 'put', async () => { const e = new Error('400'); e.response = { data: { message: 'Las escalas 1 y 2 se cruzan: cubren las mismas cantidades en la misma lista y fechas' } }; throw e; });
  await mount();
  await h.click('Agregar escala');
  await h.change(q('Desde de la escala 2'), '5');
  await h.change(q('Precio de la escala 2'), '800');
  await h.click('Guardar escalas');
  assert.match(h.text(), /se cruzan/);
  assert.equal(q('Precio de la escala 2').value, '800', 'no pierde lo que el usuario escribió');
  assert.doesNotMatch(h.text(), /Escalas guardadas/);
});

test('la calculadora muestra el precio aplicable y de dónde sale', async () => {
  await mount();
  await h.change(q('Cantidad a probar'), '20');
  await h.change(q('Lista a probar'), '1');
  await h.click('Calcular');
  assert.match(document.querySelector('[data-testid="resultado-precio"]').textContent, /900/);
  assert.match(document.querySelector('[data-testid="resultado-precio"]').textContent, /escala por cantidad/);
  await h.change(q('Cantidad a probar'), '2');
  await h.click('Calcular');
  assert.match(document.querySelector('[data-testid="resultado-precio"]').textContent, /precio base del producto/);
});

test('sin listas de precio avisa que hay que crear una primero', async (t) => {
  t.mock.method(h.http, 'get', async (url) => (url.startsWith('/productos/catalogos') ? { data: { listasPrecios: [] } } : { data: [] }));
  await mount();
  assert.equal([...document.querySelectorAll('button')].find((b) => b.textContent === 'Agregar escala').disabled, true);
  assert.match(h.text(), /Crea primero una lista de precios/);
});
