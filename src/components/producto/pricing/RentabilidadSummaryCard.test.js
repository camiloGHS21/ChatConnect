import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let loader;
let RentabilidadSummaryCard;

before(async () => {
  loader = await createSsrLoader();
  ({ default: RentabilidadSummaryCard } = await loader.load('/src/components/producto/pricing/RentabilidadSummaryCard.jsx'));
});

after(async () => loader?.close());

const cards = (props) => {
  const html = renderToStaticMarkup(React.createElement(RentabilidadSummaryCard, props));
  const fragment = JSDOM.fragment(html);
  return [...fragment.querySelectorAll('.card')];
};

test('muestra cuatro tarjetas, cuatro columnas en escritorio y dos en tablet', () => {
  const result = cards({ costoBase: 85000, precioBase: 145000, costoFinal: 101150, precioFinal: 172550 });
  assert.equal(result.length, 4);
  for (const card of result) {
    assert.ok(card.parentElement.classList.contains('col-lg-3'));
    assert.ok(card.parentElement.classList.contains('col-md-6'));
  }
  assert.match(result[0].textContent, /Utilidad Base/);
  assert.match(result[1].textContent, /Utilidad Bruta/);
  assert.match(result[2].textContent, /Margen de Utilidad Base/);
  assert.match(result[3].textContent, /Margen de Utilidad Bruta/);
  assert.deepEqual(
    result.map((card) => card.parentElement.className.match(/order-\d/)?.[0]),
    ['order-1', 'order-3', 'order-2', 'order-4'],
  );
  assert.equal(result[2].querySelector('h4').textContent.trim(), '70.59%');
  assert.equal(result[3].querySelector('h4').textContent.trim(), '84.00%');
});

test('compara utilidad base y bruta contra el mismo costo base', () => {
  const result = cards({ costoBase: 100, precioBase: 150, costoFinal: 119, precioFinal: 157.5 });
  assert.equal(result[2].querySelector('h4').textContent.trim(), '50.00%');
  assert.equal(result[3].querySelector('h4').textContent.trim(), '38.50%');
});

test('un costo final cero muestra margen cero sin división por cero', () => {
  const result = cards({ costoFinal: 0, precioFinal: 100 });
  assert.equal(result[3].querySelector('h4').textContent.trim(), '0.00%');
});

test('una pérdida muestra margen bruto negativo con estilo de alerta', () => {
  const result = cards({ costoBase: 100, costoFinal: 100, precioFinal: 80 });
  assert.equal(result[3].querySelector('h4').textContent.trim(), '-20.00%');
  assert.ok(result[3].querySelector('h4').classList.contains('text-danger'));
});
