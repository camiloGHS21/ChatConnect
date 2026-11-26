import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let ssr;
let ClientesTable;

const render = (clientes) =>
  renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(ClientesTable, { clientes, onOpenDetail: () => {} }),
    ),
  );

before(async () => {
  ssr = await createSsrLoader();
  ({ default: ClientesTable } = await ssr.load('/src/pages/clientes/components/ClientesTable.jsx'));
});

after(async () => {
  await ssr.close();
});

test('renderiza encabezados, cliente, whatsapp y coordenadas', () => {
  const html = render([
    {
      id: 179,
      nombre: 'Camilo Grajales',
      whatsapp: '573182483607',
      whatsapp_raw: '573182483607',
      documento: '282928',
      ciudad: 'Guática',
      departamento: 'Risaralda',
      direccion: 'Sanclemente',
      latitud: 5.31814,
      longitud: -75.78684,
      pedidos_count: 1,
      total_compras: 68000,
    },
  ]);
  assert.match(html, /Ubicación y Coordenadas/);
  assert.match(html, /Camilo Grajales/);
  assert.match(html, /573182483607/);
  assert.match(html, /query=5\.31814,-75\.78684/);
  assert.match(html, /1 órdenes/);
});

test('genera el enlace de chat con cliente_id y whatsapp', () => {
  const html = render([
    { id: 5, nombre: 'Ana', whatsapp: '3001112233', whatsapp_raw: '3001112233' },
  ]);
  assert.match(html, /\/chat\?/);
  assert.match(html, /cliente_id=5/);
  assert.match(html, /whatsapp=3001112233/);
});

test('muestra el estado vacío cuando no hay clientes', () => {
  const html = render([]);
  assert.match(html, /No se encontraron clientes registrados/);
});
