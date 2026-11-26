import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let ssr;
let ClienteMapa;

const render = (cliente) => renderToStaticMarkup(React.createElement(ClienteMapa, { cliente }));

before(async () => {
  ssr = await createSsrLoader();
  ({ default: ClienteMapa } = await ssr.load('/src/pages/clientes/components/ClienteMapa.jsx'));
});

after(async () => {
  await ssr.close();
});

test('con coordenadas incrusta el mapa y ofrece abrir en Google Maps', () => {
  const html = render({ nombre: 'Camilo', latitud: 5.31814, longitud: -75.78684 });
  assert.match(html, /<iframe/);
  assert.match(html, /q=5\.31814,-75\.78684/);
  assert.match(html, /output=embed/);
  assert.match(html, /5\.31814, -75\.78684/);
  assert.match(html, /Abrir en Google Maps/);
});

test('sin coordenadas pero con dirección ofrece buscar la dirección', () => {
  const html = render({ ciudad: 'Guática', departamento: 'Risaralda', direccion: 'Sanclemente' });
  assert.match(html, /Buscar dirección en Google Maps/);
  assert.match(html, /Sanclemente/);
  assert.doesNotMatch(html, /<iframe/);
});

test('sin dirección ni coordenadas muestra un aviso neutro', () => {
  const html = render({});
  assert.match(html, /no tiene dirección ni coordenadas/);
  assert.doesNotMatch(html, /<iframe/);
});
