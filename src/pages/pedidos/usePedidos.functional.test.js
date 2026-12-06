import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createFunctionalHarness, deferred } from '../../test-utils/functionalHarness.js';

let h;
let usePedidos;
const orders = [
  { id: 11, numero_pedido: 'PED/11 A', cliente_nombre: 'Ana López', whatsapp: '+57 300111', whatsapp_raw: '57300111', cliente_id: 7, estado: 'pendiente', total: '12500' },
  { id: 12, numero_pedido: 'PED-12', cliente_nombre: 'Luis', whatsapp: '300222', cliente_id: 8, estado: 'entregado', total: 8000 },
  { id: 13, estado: 'pendiente', total: 'no-numérico' },
];
const metrics = { totalPendientes: 6, totalPreparacion: 3, totalDespachados: 1, totalEntregados: 20 };
const listUrl = '/pedido?empresa_id=1';
const kpiUrl = '/pedido/kpis?empresa_id=1';
const detailUrl = '/pedido/11?empresa_id=1';
const state = () => h.read('#pedidos');
const ids = () => state().filteredOrders.map((order) => order.id);
function PedidosProbe() {
  const p = usePedidos();
  return React.createElement('section', null,
    React.createElement('output', { id: 'pedidos' }, JSON.stringify(p)),
    React.createElement('input', { id: 'search', value: p.searchTerm, onChange: (e) => p.setSearchTerm(e.target.value) }),
    React.createElement('select', { id: 'status', value: p.statusFilter, onChange: (e) => p.setStatusFilter(e.target.value) },
      ...['all', 'pendiente', 'entregado'].map((value) => React.createElement('option', { key: value, value }, value))),
    React.createElement('button', { onClick: p.cargarDatos }, 'Recargar'),
    React.createElement('button', { onClick: () => p.setShowDetailModal(false) }, 'Cerrar detalle'),
    ...p.filteredOrders.flatMap((order) => [
      React.createElement('button', { key: `open-${order.id}`, onClick: () => p.handleOpenDetail(order) }, `Detalle ${order.id}`),
      React.createElement('button', { key: `update-${order.id}`, onClick: () => p.handleUpdateStatus(order.id, 'entregado') }, `Entregar ${order.id}`),
      React.createElement('button', { key: `send-${order.id}`, onClick: () => p.handleNotificarDespachoChat(order) }, `Despachar ${order.id}`),
      React.createElement('button', { key: `chat-${order.id}`, onClick: () => p.handleNavigateChat(order.cliente_id) }, `Chat ${order.id}`),
      React.createElement('button', { key: `export-${order.id}`, onClick: () => p.handleExport(order, 'excel') }, `Exportar ${order.id}`),
    ]));
}
const mount = () => h.render(h.wrap(React.createElement(PedidosProbe), { route: '/pedidos' }));
const mockGet = (t, overrides = {}) => t.mock.method(h.http, 'get', async (url) => {
  if (Object.hasOwn(overrides, url)) return { data: overrides[url] };
  if (url === listUrl) return { data: structuredClone(orders) };
  if (url === kpiUrl) return { data: metrics };
  if (url === detailUrl) return { data: { ...orders[0], items: [{ id: 1, cantidad: 2 }], historial: [] } };
  assert.fail(`Unexpected GET ${url}`);
});

before(async () => {
  h = await createFunctionalHarness();
  ({ usePedidos } = await h.load('/src/pages/pedidos/usePedidos.js'));
});
beforeEach((t) => { h.begin(t); mockGet(t); });
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('carga lista y KPIs concurrentemente y sustituye ceros por las métricas del API', async (t) => {
  const list = deferred();
  const kpis = deferred();
  t.mock.method(h.http, 'get', (url) => url === listUrl ? list.promise : kpis.promise);
  await mount();
  assert.equal(state().loading, true);
  assert.deepEqual(state().orders, []);
  assert.deepEqual(h.http.get.mock.calls.map((call) => call.arguments[0]).sort(), [listUrl, kpiUrl].sort());
  await act(async () => list.resolve({ data: orders }));
  assert.equal(state().loading, true);
  await act(async () => kpis.resolve({ data: metrics }));
  assert.equal(state().loading, false);
  assert.deepEqual(state().orders, orders);
  for (const key of Object.keys(metrics)) assert.equal(state()[key], metrics[key]);
});

test('lista nula y métricas nulas producen estado vacío estable', async (t) => {
  mockGet(t, { [listUrl]: null, [kpiUrl]: null });
  await mount();
  assert.deepEqual(state().orders, []);
  assert.deepEqual(ids(), []);
  assert.equal(state().totalPendientes, 0);
  assert.equal(state().totalPreparacion, 0);
  assert.equal(state().totalDespachados, 0);
  assert.equal(state().totalEntregados, 0);
  assert.equal(state().loading, false);
});

test('sin KPIs las cuatro tarjetas quedan en cero sin propagar NaN', async (t) => {
  mockGet(t, { [kpiUrl]: null });
  await mount();
  assert.equal(state().orders.length, 3);
  for (const key of Object.keys(metrics)) assert.equal(state()[key], 0);
});

for (const [term, expected] of [
  ['  ANA LÓPEZ  ', [11]], ['ped-12', [12]], ['+57 300', [11]], ['57300111', [11]], ['inexistente', []],
]) {
  test(`búsqueda "${term}" filtra datos renderizados y no vuelve a consultar`, async () => {
    await mount();
    await h.change('#search', term);
    assert.deepEqual(ids(), expected);
    assert.equal(h.http.get.mock.callCount(), 2);
  });
}

test('combina estado y búsqueda; limpiar ambos recupera todos los pedidos', async () => {
  await mount();
  await h.change('#status', 'pendiente');
  assert.deepEqual(ids(), [11, 13]);
  await h.change('#search', 'Luis');
  assert.deepEqual(ids(), []);
  await h.change('#status', 'entregado');
  assert.deepEqual(ids(), [12]);
  await h.change('#search', '');
  await h.change('#status', 'all');
  assert.deepEqual(ids(), [11, 12, 13]);
});

test('detalle abre con caché y se hidrata con ítems reales; cerrar cambia visibilidad', async (t) => {
  const detail = deferred();
  await mount();
  t.mock.method(h.http, 'get', (url) => { assert.equal(url, detailUrl); return detail.promise; });
  await h.click('Detalle 11');
  assert.equal(state().showDetailModal, true);
  assert.deepEqual(state().selectedOrder, orders[0]);
  const full = { ...orders[0], items: [{ producto_id: 4, cantidad: 3 }], total: 30000 };
  await act(async () => detail.resolve({ data: full }));
  assert.deepEqual(state().selectedOrder, full);
  await h.click('Cerrar detalle');
  assert.equal(state().showDetailModal, false);
});

test('detalle rechazado conserva la selección y el modal en vez de borrar la caché', async (t) => {
  t.mock.method(console, 'warn', () => {});
  await mount();
  t.mock.method(h.http, 'get', async () => { throw new Error('Detalle no disponible'); });
  await h.click('Detalle 11');
  assert.equal(state().showDetailModal, true);
  assert.deepEqual(state().selectedOrder, orders[0]);
});

test('cambiar estado espera confirmación y sincroniza lista, detalle abierto y KPIs', async (t) => {
  const patch = deferred();
  t.mock.method(h.http, 'patch', () => patch.promise);
  await mount();
  await h.click('Detalle 11');
  mockGet(t, { [kpiUrl]: { ...metrics, totalPendientes: 5, totalEntregados: 21 } });
  await h.click('Entregar 11');
  assert.equal(state().orders[0].estado, 'pendiente');
  assert.deepEqual(h.http.patch.mock.calls[0].arguments, [
    '/pedido/11/estado?empresa_id=1', { estado: 'entregado', comentario: 'Cambio a entregado' },
  ]);
  await act(async () => patch.resolve({ data: { total: 40000, historial: [{ estado: 'entregado' }] } }));
  assert.equal(state().orders[0].estado, 'entregado');
  assert.equal(state().selectedOrder.estado, 'entregado');
  assert.equal(state().selectedOrder.total, 40000);
  assert.equal(state().selectedOrder.items.length, 1);
  assert.deepEqual(state().orders[1], orders[1]);
  assert.equal(state().totalEntregados, 21);
  assert.equal(state().totalPendientes, 5);
});

test('rechazo de cambio de estado conserva lista, detalle y KPIs', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(h.http, 'patch', async () => { throw new Error('Transición no permitida'); });
  await mount();
  await h.click('Detalle 11');
  const previous = state();
  await h.click('Entregar 11');
  assert.deepEqual(state().orders, previous.orders);
  assert.deepEqual(state().selectedOrder, previous.selectedOrder);
  assert.equal(state().totalEntregados, previous.totalEntregados);
});

test('fallo de KPIs tras confirmar estado no revierte la mutación exitosa', async (t) => {
  t.mock.method(h.http, 'patch', async () => ({ data: {} }));
  await mount();
  t.mock.method(h.http, 'get', async () => { throw new Error('KPIs no disponibles'); });
  await h.click('Entregar 11');
  assert.equal(state().orders[0].estado, 'entregado');
  assert.equal(state().totalEntregados, metrics.totalEntregados);
});

test('despachar actualiza estado y navega con cliente, pedido codificado y acción', async (t) => {
  t.mock.method(h.http, 'patch', async () => ({ data: {} }));
  await mount();
  await h.click('Despachar 11');
  assert.equal(state().orders[0].estado, 'despachado');
  assert.equal(h.session().path, '/chat?clienteId=7&pedido=PED%2F11%20A&action=despachado');
  assert.deepEqual(h.http.patch.mock.calls[0].arguments[1], { estado: 'despachado', comentario: 'Cambio a despachado' });
});

test('notificar pedido entregado navega sin degradar su estado ni mutar el API', async () => {
  await mount();
  await h.click('Despachar 12');
  assert.equal(state().orders[1].estado, 'entregado');
  assert.equal(h.http.patch.mock.callCount(), 0);
  assert.equal(h.session().path, '/chat?clienteId=8&pedido=PED-12&action=despachado');
});

test('abrir chat usa el cliente seleccionado sin actualizar pedidos', async () => {
  await mount();
  await h.click('Chat 11');
  assert.equal(h.session().path, '/chat?clienteId=7');
  assert.equal(h.http.patch.mock.callCount(), 0);
});

test('error de carga termina spinner y reintento recupera la lista', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(h.http, 'get', async () => { throw new Error('Sin conexión'); });
  await mount();
  assert.equal(state().loading, false);
  assert.deepEqual(state().orders, []);
  mockGet(t);
  await h.click('Recargar');
  assert.deepEqual(ids(), [11, 12, 13]);
  assert.equal(state().loading, false);
});

test('exportación que falla al completar detalle muestra error y conserva los pedidos', async (t) => {
  t.mock.method(console, 'error', () => {});
  await mount();
  t.mock.method(h.http, 'get', async () => { throw new Error('Detalle no disponible'); });
  await h.click('Exportar 11');
  assert.match(h.query('.toast.bg-danger').textContent, /No se pudo generar el archivo: Detalle no disponible/);
  assert.deepEqual(state().orders, orders);
});

test('RF-21: se actualiza solo cada 15 s sin spinner y conserva lo mostrado si un refresco falla', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  await mount();
  assert.deepEqual(ids(), [11, 12, 13]);
  const llamadas = () => h.http.get.mock.calls.length;
  const antes = llamadas();

  const nuevo = { id: 14, numero_pedido: 'PED-14', cliente_nombre: 'Nuevo', estado: 'pendiente', total: 1000 };
  h.http.get.mock.mockImplementation(async (url) => ({ data: url === listUrl ? [...structuredClone(orders), nuevo] : metrics }));
  await act(async () => { t.mock.timers.tick(15000); });
  assert.equal(llamadas(), antes + 2, 'lista y KPIs se vuelven a pedir');
  assert.deepEqual(ids(), [11, 12, 13, 14], 'el pedido nuevo aparece sin recargar');
  assert.equal(state().loading, false, 'el refresco no muestra spinner');
  assert.ok(state().ultimaActualizacion);

  h.http.get.mock.mockImplementation(async () => { throw new Error('red caída'); });
  await act(async () => { t.mock.timers.tick(15000); });
  assert.deepEqual(ids(), [11, 12, 13, 14], 'un fallo no borra la lista');
});
