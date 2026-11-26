import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let ssr;
let ClientesMetricsCards;

const render = (kpis) => renderToStaticMarkup(React.createElement(ClientesMetricsCards, { kpis }));

before(async () => {
  ssr = await createSsrLoader();
  ({ default: ClientesMetricsCards } = await ssr.load('/src/pages/clientes/components/ClientesMetricsCards.jsx'));
});

after(async () => {
  await ssr.close();
});

test('muestra los KPIs de clientes, pedidos, ventas y georreferenciación', () => {
  const html = render({
    total_clientes: 10,
    pedidos_formalizados: 25,
    ventas_whatsapp: 1_500_000,
    georreferenciados_porcentaje: 80,
  });
  assert.match(html, /Clientes WhatsApp/);
  assert.match(html, /Pedidos Formalizados/);
  assert.match(html, /\$1,5M/);
  assert.match(html, /80%/);
});

test('usa valores por defecto cuando no hay KPIs', () => {
  const html = render({});
  assert.match(html, /0%/);
  assert.match(html, /\$0/);
});
