import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSsrLoader } from '../../test-utils/viteSsr.js';

let loader;
let ui;
before(async () => {
  loader = await createSsrLoader();
  ui = await loader.load('/src/components/skeleton/index.js');
});
after(async () => loader?.close?.());

const html = (element) => renderToStaticMarkup(element);

test('Skeleton es decorativo, acepta medidas numéricas y círculo', () => {
  const out = html(React.createElement(ui.Skeleton, { width: 40, height: 40, circle: true }));
  assert.match(out, /aria-hidden="true"/);
  assert.match(out, /class="skeleton"/);
  assert.match(out, /width:40px/);
  assert.match(out, /border-radius:50%/);
});

test('SkeletonGroup anuncia la carga una sola vez a lectores de pantalla', () => {
  const out = html(React.createElement(ui.SkeletonGroup, { label: 'Cargando clientes…' }, 'x'));
  assert.match(out, /role="status"/);
  assert.match(out, /aria-busy="true"/);
  assert.equal((out.match(/Cargando clientes…/g) || []).length, 1);
});

test('SkeletonRows pinta una fila por cada fila pedida y una celda por columna', () => {
  const out = html(React.createElement('table', null, React.createElement('tbody', null,
    React.createElement(ui.SkeletonRows, { celdas: [60, 'avatar', 'badge', 'acciones'], filas: 3 }))));
  assert.equal((out.match(/<tr /g) || []).length, 3);
  assert.equal((out.match(/<td>/g) || []).length, 12);
});

test('KpiValue muestra skeleton mientras carga y el valor cuando llega', () => {
  assert.match(html(React.createElement(ui.KpiValue, { loading: true }, '5')), /class="skeleton d-block"/);
  const listo = html(React.createElement(ui.KpiValue, { loading: false }, '5'));
  assert.match(listo, /class="kpi-value"/);
  assert.match(listo, />5</);
});

test('SkeletonTable conserva los títulos de columna que se le dan', () => {
  const out = html(React.createElement(ui.SkeletonTable, { columnas: ['Cliente', 'Total', 'Estado', 'Acciones'], filas: 2 }));
  for (const titulo of ['Cliente', 'Total', 'Estado', 'Acciones']) assert.match(out, new RegExp(titulo));
});
