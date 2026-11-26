import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let ssr;
let ClienteUbicacion;

const render = (cliente) => renderToStaticMarkup(React.createElement(ClienteUbicacion, { cliente }));

before(async () => {
  ssr = await createSsrLoader();
  ({ default: ClienteUbicacion } = await ssr.load('/src/pages/clientes/components/ClienteUbicacion.jsx'));
});

after(async () => {
  await ssr.close();
});

test('con texto y coordenadas muestra ambos enlaces a Google Maps', () => {
  const html = render({
    ciudad: 'Guática',
    departamento: 'Risaralda',
    direccion: 'Sanclemente',
    latitud: 5.31814,
    longitud: -75.78684,
  });
  assert.match(html, /Guática/);
  assert.match(html, /query=5\.31814,-75\.78684/);
  assert.match(html, /query=Sanclemente%2C%20Gu%C3%A1tica%2C%20Risaralda/);
});

test('con solo coordenadas NO muestra el aviso "Sin ubicación registrada"', () => {
  const html = render({ latitud: 5.31814, longitud: -75.78684 });
  assert.match(html, /query=5\.31814,-75\.78684/);
  assert.doesNotMatch(html, /Sin ubicación registrada/);
});

test('con solo texto enlaza la dirección y no muestra coordenadas', () => {
  const html = render({ ciudad: 'Guática', departamento: 'Risaralda', direccion: 'Sanclemente' });
  assert.match(html, /query=Sanclemente%2C%20Gu%C3%A1tica%2C%20Risaralda/);
  assert.doesNotMatch(html, /current-location/);
});

test('sin datos muestra el aviso de ubicación no registrada', () => {
  const html = render({});
  assert.match(html, /Sin ubicación registrada/);
});
