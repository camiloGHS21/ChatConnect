import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createFunctionalHarness } from '../../test-utils/functionalHarness.js';

let h;
let AnimatedRoutes;
let Router;
const e = React.createElement;

before(async () => {
  h = await createFunctionalHarness();
  ({ default: AnimatedRoutes } = await h.load('/src/components/layout/AnimatedRoutes.jsx'));
  Router = await import('react-router-dom');
});
beforeEach((t) => h.begin(t));
afterEach(async () => h.cleanup());
after(async () => h?.close());

const panel = (texto, ...enlaces) => e('div', { className: 'page-content' }, e('div', { className: 'container-xxl' },
  e('h1', null, texto), ...enlaces.map(([a, label]) => e(Router.Link, { key: a, to: a }, label))));
const pagina = (nodo) => e(Router.Route, { path: nodo.path, element: nodo.element });
const montar = (panelA = true) => h.render(h.wrap(e(AnimatedRoutes, null,
  pagina({ path: '/a', element: panelA ? panel('Página A', ['/b', 'ir a B'], ['/a?x=1', 'misma página']) : e('main', null, 'Sin panel', e(Router.Link, { to: '/b' }, 'ir a B')) }),
  pagina({ path: '/b', element: panel('Página B') }),
), { route: '/a' }));
const esperar = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const envoltorio = () => h.query('.route-transition');

test('al navegar, la página actual sale primero y la nueva entra después', async () => {
  await montar();
  assert.match(envoltorio().className, /route-entra route-ciclo-0/);
  await h.click([...document.querySelectorAll('a')].find((a) => a.textContent === 'ir a B'));
  assert.match(envoltorio().className, /route-sale/);
  assert.match(h.text(), /Página A/, 'la página vieja sigue visible mientras sale');
  assert.ok(document.querySelector('.route-progress-sale'));
  await esperar(260);
  assert.match(envoltorio().className, /route-entra route-ciclo-1/);
  assert.match(h.text(), /Página B/);
  assert.doesNotMatch(h.text(), /Página A/);
  assert.ok(document.querySelector('.route-progress-entra'));
});

test('un cambio de parámetros en la misma ruta es inmediato y sin animación de salida', async () => {
  await montar();
  await h.click([...document.querySelectorAll('a')].find((a) => a.textContent === 'misma página'));
  assert.doesNotMatch(envoltorio().className, /route-sale/);
  assert.match(envoltorio().className, /route-ciclo-0/);
});

test('sin panel en pantalla (login o punto de venta) navega al instante', async () => {
  await montar(false);
  await h.click([...document.querySelectorAll('a')].find((a) => a.textContent === 'ir a B'));
  assert.doesNotMatch(envoltorio().className, /route-sale/);
  assert.match(h.text(), /Página B/);
});
