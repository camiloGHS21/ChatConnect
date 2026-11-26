import test from 'node:test';
import assert from 'node:assert/strict';
import {
  construirDireccionTexto,
  formatearCoordenadas,
  tieneCoordenadas,
  urlBuscarDireccion,
  urlGoogleMaps,
  urlMapaEmbebido,
} from './geo.js';

test('tieneCoordenadas acepta lat/lng numéricos (incluido 0) y rechaza nulos o ausentes', () => {
  assert.equal(tieneCoordenadas({ latitud: 5.31814, longitud: -75.78684 }), true);
  assert.equal(tieneCoordenadas({ latitud: 0, longitud: 0 }), true);
  assert.equal(tieneCoordenadas({ latitud: 5.3, longitud: null }), false);
  assert.equal(tieneCoordenadas({ latitud: null, longitud: -75.7 }), false);
  assert.equal(tieneCoordenadas({}), false);
  assert.equal(tieneCoordenadas(), false);
});

test('formatearCoordenadas fija 5 decimales', () => {
  assert.equal(formatearCoordenadas(5.31814, -75.78684), '5.31814, -75.78684');
  assert.equal(formatearCoordenadas(5.31814159, -75.78684999), '5.31814, -75.78685');
  assert.equal(formatearCoordenadas(0, 0), '0.00000, 0.00000');
});

test('construirDireccionTexto une dirección, ciudad y departamento', () => {
  assert.equal(
    construirDireccionTexto({ direccion: 'Sanclemente', ciudad: 'Guática', departamento: 'Risaralda' }),
    'Sanclemente, Guática, Risaralda',
  );
  assert.equal(construirDireccionTexto({ ciudad: 'Pereira', departamento: 'Risaralda' }), 'Pereira, Risaralda');
  assert.equal(construirDireccionTexto({ ciudad: 'Pereira' }), 'Pereira');
});

test('construirDireccionTexto ignora marcadores vacíos y valores no textuales', () => {
  assert.equal(construirDireccionTexto({}), '');
  assert.equal(construirDireccionTexto({ direccion: 'Sin dirección', ciudad: 'No especificada' }), '');
  assert.equal(construirDireccionTexto({ direccion: '   ', ciudad: ' Bogotá ', departamento: null }), 'Bogotá');
  assert.equal(construirDireccionTexto({ ciudad: 12345 }), '');
});

test('urlGoogleMaps arma el enlace de búsqueda por coordenadas', () => {
  assert.equal(
    urlGoogleMaps(5.31814, -75.78684),
    'https://www.google.com/maps/search/?api=1&query=5.31814,-75.78684',
  );
});

test('urlBuscarDireccion codifica la dirección de texto', () => {
  const url = urlBuscarDireccion('Sanclemente, Guática, Risaralda');
  assert.equal(
    url,
    'https://www.google.com/maps/search/?api=1&query=Sanclemente%2C%20Gu%C3%A1tica%2C%20Risaralda',
  );
  assert.ok(url.startsWith('https://www.google.com/maps/search/?api=1&query='));
});

test('urlMapaEmbebido apunta al embed sin API key', () => {
  assert.equal(urlMapaEmbebido(5.31814, -75.78684), 'https://maps.google.com/maps?q=5.31814,-75.78684&z=15&output=embed');
});
