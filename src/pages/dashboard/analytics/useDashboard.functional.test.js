import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createFunctionalHarness, deferred } from '../../../test-utils/functionalHarness.js';

let h;
let useDashboard;
function DashboardProbe({ empresaId }) {
  const { recargar, error, ...state } = useDashboard(empresaId);
  return React.createElement('section', null,
    React.createElement('output', { id: 'dashboard' }, JSON.stringify({ ...state, error: error?.message ?? null })),
    React.createElement('button', { onClick: recargar }, 'Recargar'));
}
const mount = (empresaId) => h.render(React.createElement(DashboardProbe, { empresaId }));
const state = () => h.read('#dashboard');
const resumen = {
  kpis: { clientes_whatsapp: '1234', conversaciones: 45, pedidos_hoy: 2, monto_hoy: 4800000, stock_criticos: 3 },
  automatizacion: { ia: 30, humano: 10, ia_porcentaje: 75 },
  series: { etiquetas: ['Lun', 'Mar'], mensajes: [4, 8], pedidos: [1, 2] },
  ultimos_pedidos: [{ id: 10, numero_pedido: 'PED-10' }],
  zonas_entrega: Array.from({ length: 6 }, (_, i) => ({ name: `Zona ${i}`, porcentaje: 20, amount: 4 })),
  canales_atencion: [{ name: 'WhatsApp', porcentaje: 80, amount: 8 }],
  top_productos: [
    { id: 1, nombre: 'Producto A', precio: 4800000, cantidad: 4 },
    { id: 2, nombre: 'Producto B', precio: 25000 },
    { id: 3, nombre: 'Producto C', precio: 900 },
  ],
};

before(async () => {
  h = await createFunctionalHarness();
  ({ useDashboard } = await h.load('/src/pages/dashboard/analytics/useDashboard.js'));
});
beforeEach((t) => h.begin(t));
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('petición inicial muestra carga y valores seguros hasta resolver el contrato /dashboard', async (t) => {
  const pending = deferred();
  t.mock.method(h.http, 'get', (url) => {
    assert.equal(url, '/dashboard?empresa_id=1');
    return pending.promise;
  });
  await mount();
  assert.equal(state().loading, true);
  assert.equal(state().error, null);
  assert.deepEqual(state().tarjetas.map((card) => card.amount), ['0', '0', '0 ($0)', '0 críticos']);
  assert.deepEqual(state().series, { etiquetas: [], mensajes: [], pedidos: [] });
  await act(async () => pending.resolve({ data: resumen }));
  assert.equal(state().loading, false);
  assert.equal(state().kpis.clientes_whatsapp, '1234');
});

test('adapta KPIs, COP, zonas, canales y productos sin perder datos de negocio', async (t) => {
  t.mock.method(h.http, 'get', async () => ({ data: resumen }));
  await mount(12);
  const rendered = state();
  assert.deepEqual(rendered.tarjetas.map(({ name, amount }) => ({ name, amount })), [
    { name: 'Clientes WhatsApp', amount: '1.234' },
    { name: 'Conversaciones', amount: '45' },
    { name: 'Pedidos Hoy', amount: '2 ($4,8M)' },
    { name: 'Alertas de existencias', amount: '3 críticos' },
  ]);
  assert.deepEqual(rendered.automatizacion, resumen.automatizacion);
  assert.deepEqual(rendered.series, resumen.series);
  assert.deepEqual(rendered.ultimosPedidos, resumen.ultimos_pedidos);
  assert.deepEqual(rendered.zonasEntrega[0], {
    icon: 'tabler:map-pin', name: 'Zona 0', value: 20, amount: 4, variant: 'primary',
  });
  assert.equal(rendered.zonasEntrega[5].variant, 'primary');
  assert.deepEqual(rendered.canalesAtencion, [{ name: 'WhatsApp', percentage: 80, amount: 8 }]);
  assert.deepEqual(rendered.topProductos[0], { id: 1, nombre: 'Producto A', precio: '$4,8M', cantidad: 4 });
  assert.deepEqual(rendered.topProductos.map((p) => p.precio), ['$4,8M', '$25K', '$900']);
  assert.deepEqual(h.http.get.mock.calls[0].arguments, ['/dashboard?empresa_id=12']);
});

for (const data of [null, {}]) {
  test(`respuesta ${data === null ? 'nula' : 'parcial'} deja listas vacías y valores por defecto`, async (t) => {
    t.mock.method(h.http, 'get', async () => ({ data }));
    await mount();
    const rendered = state();
    assert.equal(rendered.loading, false);
    assert.equal(rendered.error, null);
    for (const key of ['ultimosPedidos', 'zonasEntrega', 'canalesAtencion', 'topProductos']) {
      assert.deepEqual(rendered[key], []);
    }
    assert.deepEqual(rendered.automatizacion, { ia: 0, humano: 0, ia_porcentaje: 0 });
    assert.deepEqual(rendered.kpis, {});
  });
}

test('fallo inicial termina carga; recargar limpia el error y recupera datos', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(h.http, 'get', async () => { throw new Error('Resumen no disponible'); });
  await mount(5);
  assert.equal(state().loading, false);
  assert.equal(state().error, 'Resumen no disponible');
  const retry = deferred();
  t.mock.method(h.http, 'get', () => retry.promise);
  await h.click('Recargar');
  assert.equal(state().loading, true);
  assert.equal(state().error, null);
  await act(async () => retry.resolve({ data: resumen }));
  assert.equal(state().loading, false);
  assert.equal(state().tarjetas[0].amount, '1.234');
});

test('fallo al refrescar conserva los datos anteriores y expone el error', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(h.http, 'get', async () => ({ data: resumen }));
  await mount();
  t.mock.method(h.http, 'get', async () => { throw new Error('Sin conexión'); });
  await h.click('Recargar');
  assert.equal(state().error, 'Sin conexión');
  assert.equal(state().loading, false);
  assert.deepEqual(state().ultimosPedidos, resumen.ultimos_pedidos);
});

test('cambiar empresa vuelve a consultar y sustituye los datos renderizados', async (t) => {
  const urls = [];
  t.mock.method(h.http, 'get', async (url) => {
    urls.push(url);
    return { data: url.endsWith('=2') ? { kpis: { conversaciones: 99 } } : resumen };
  });
  await mount(1);
  assert.equal(state().tarjetas[1].amount, '45');
  await mount(2);
  assert.equal(state().tarjetas[1].amount, '99');
  assert.deepEqual(state().ultimosPedidos, []);
  assert.deepEqual(urls, ['/dashboard?empresa_id=1', '/dashboard?empresa_id=2']);
});
