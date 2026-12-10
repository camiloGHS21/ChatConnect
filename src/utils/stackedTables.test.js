import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { etiquetarTabla } from './stackedTables.js';

const tabla = (html, clase = '') => {
  const { document } = new JSDOM(`<table class="${clase}">${html}</table>`).window;
  return document.querySelector('table');
};
const cabecera = '<thead><tr><th>Cliente</th><th>WhatsApp</th><th>Pedidos</th><th class="text-end">Acciones</th></tr></thead>';

test('etiqueta cada celda con su encabezado y marca título, campos y acciones', () => {
  const t = tabla(`${cabecera}<tbody><tr><td>Ana</td><td>+57 1</td><td>3</td><td><button>ver</button></td></tr></tbody>`);
  assert.equal(etiquetarTabla(t), true);
  assert.equal(t.dataset.stack, '1');
  assert.equal(t.dataset.actions, '1');
  const celdas = [...t.querySelectorAll('td')];
  assert.deepEqual(celdas.map((c) => c.dataset.cell), ['title', 'field', 'field', 'actions']);
  assert.deepEqual(celdas.map((c) => c.dataset.label), ['', 'WhatsApp', 'Pedidos', '']);
});

test('una fila de estado vacío con colspan ocupa todo el ancho', () => {
  const t = tabla(`${cabecera}<tbody><tr><td colspan="4">Sin datos</td></tr></tbody>`);
  etiquetarTabla(t);
  assert.equal(t.querySelector('td').dataset.cell, 'full');
});

test('la primera celda puede ser th de fila y la columna sin título final cuenta como acciones', () => {
  const t = tabla('<thead><tr><th>Nombre</th><th>Tipo</th><th>Valor</th><th></th></tr></thead><tbody><tr><th scope="row">IVA</th><td>%</td><td>19</td><td>…</td></tr></tbody>');
  etiquetarTabla(t);
  assert.deepEqual([...t.querySelectorAll('tbody > tr > *')].map((c) => c.dataset.cell), ['title', 'field', 'field', 'actions']);
});

test('no apila tablas angostas, sin encabezado o marcadas no-stack', () => {
  const angosta = tabla('<thead><tr><th>A</th><th>B</th><th>C</th></tr></thead><tbody><tr><td>1</td><td>2</td><td>3</td></tr></tbody>');
  const sinCabecera = tabla('<tbody><tr><td>1</td><td>2</td><td>3</td><td>4</td></tr></tbody>');
  const excluida = tabla(`${cabecera}<tbody><tr><td>1</td><td>2</td><td>3</td><td>4</td></tr></tbody>`, 'no-stack');
  for (const t of [angosta, sinCabecera, excluida]) {
    assert.equal(etiquetarTabla(t), false);
    assert.equal(t.hasAttribute('data-stack'), false);
    assert.equal(t.querySelector('[data-cell]'), null);
  }
});

test('una primera columna de numeración (#) se oculta y el título pasa a la siguiente', () => {
  const t = tabla('<thead><tr><th>#</th><th>Nombre</th><th>Productos</th><th>Estado</th></tr></thead><tbody><tr><td>1</td><td>General</td><td>2</td><td>Activo</td></tr></tbody>');
  etiquetarTabla(t);
  assert.deepEqual([...t.querySelectorAll('td')].map((c) => c.dataset.cell), ['index', 'title', 'field', 'field']);
});
