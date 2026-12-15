import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createFunctionalHarness, deferred } from '../../../test-utils/functionalHarness.js';

let h;
let ModalAjustarStock;
let saved;
let hidden;
const producto = { id: 42, nombre: 'Café premium', sku: 'CAFE-01', existencia: 10, reservado: 3 };
const mount = (props = {}) => h.render(React.createElement(ModalAjustarStock, {
  show: true, producto, onHide: () => { hidden += 1; }, onStockUpdated: (value) => saved.push(value), ...props,
}));

before(async () => {
  h = await createFunctionalHarness();
  ({ default: ModalAjustarStock } = await h.load('/src/pages/inventario/components/ModalAjustarStock.jsx'));
});
beforeEach((t) => {
  h.begin(t);
  // Sin atributos disponibles el modal se comporta como siempre.
  t.mock.method(h.http, 'get', async () => ({ data: null }));
  saved = [];
  hidden = 0;
});
afterEach(async () => h.cleanup());
after(async () => h?.close());

test('sin producto no renderiza modal ni consulta el API', async () => {
  await mount({ producto: null });
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(h.http.post.mock.callCount(), 0);
});

test('muestra existencia y reservas, y calcula cuántas quedarán al agregar', async () => {
  await mount();
  assert.match(h.text(), /Café premium/);
  assert.match(h.text(), /Existencia actual: 10 uds/);
  assert.match(h.text(), /Reservado WhatsApp: 3 uds/);
  assert.equal(h.query('input[type="number"]').value, '');
  assert.match(h.text(), /Tienes10\+ 0=Quedarán10/);
  await h.change('input[type="number"]', '3');
  assert.match(h.text(), /Tienes10\+ 3=Quedarán13/);
  await h.change('input[type="number"]', '7');
  assert.match(h.text(), /Tienes10\+ 7=Quedarán17/);
  assert.equal(h.http.post.mock.callCount(), 0);
});

for (const value of ['', '0', '-1', '2.5']) {
  test(`cantidad ${value || 'vacía'} muestra validación sin guardar ni cerrar`, async () => {
    await mount();
    await h.change('input[type="number"]', value);
    await h.click('Agregar al inventario');
    assert.match(h.query('[role="alert"]').textContent, /entero mayor que 0/);
    assert.equal(h.http.post.mock.callCount(), 0);
    assert.deepEqual(saved, []);
    assert.equal(hidden, 0);
  });
}

test('guardar espera el API, bloquea acciones y devuelve el registro persistido al padre', async (t) => {
  const pending = deferred();
  const updated = { ...producto, existencia: 13, disponible: 10 };
  t.mock.method(h.http, 'post', () => pending.promise);
  await mount();
  await h.change('input[type="number"]', '3');
  await h.change('select', 'Devolución de cliente');
  await h.click('Agregar al inventario');
  assert.equal(h.button('Agregar al inventario').disabled, true);
  assert.equal(h.button('Cancelar').disabled, true);
  assert.deepEqual(saved, []);
  assert.equal(hidden, 0);
  assert.deepEqual(h.http.post.mock.calls[0].arguments, [
    '/inventario/42/ajuste?empresa_id=1', { incremento: 3, motivo: 'Devolución de cliente' },
  ]);
  await h.click('Agregar al inventario');
  assert.equal(h.http.post.mock.callCount(), 1);
  await act(async () => pending.resolve({ data: updated }));
  assert.deepEqual(saved, [updated]);
  assert.equal(hidden, 1);
  assert.equal(h.button('Agregar al inventario').disabled, false);
});

test('admite producto_id y usa motivo inicial cuando no se modifica', async (t) => {
  t.mock.method(h.http, 'post', async () => ({ data: { producto_id: 9, existencia: 12 } }));
  await mount({ producto: { producto_id: 9, nombre: 'Sin id alias', existencia: 5 } });
  await h.change('input[type="number"]', '7');
  await h.click('Agregar al inventario');
  assert.deepEqual(h.http.post.mock.calls[0].arguments, [
    '/inventario/9/ajuste?empresa_id=1', { incremento: 7, motivo: 'Entrada de mercancía / Proveedor' },
  ]);
  assert.deepEqual(saved, [{ producto_id: 9, existencia: 12 }]);
});

test('envía la empresa de la sesión activa, no una empresa fija', async (t) => {
  localStorage.setItem('_REBACK_AUTH_KEY_', JSON.stringify({ token: 'jwt-test', user: { id: 8, empresa_id: 3 }, empresa: { id: 3 } }));
  t.mock.method(h.http, 'post', async () => ({ data: { id: 42, existencia: 7 } }));
  await mount();
  await h.change('input[type="number"]', '2');
  await h.click('Agregar al inventario');
  assert.equal(h.http.post.mock.calls[0].arguments[0], '/inventario/42/ajuste?empresa_id=3');
});

test('error backend mantiene modal y datos editados; reintentar guarda con éxito', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(h.http, 'post', async () => { throw { response: { data: { message: 'No tiene permiso para ajustar' } } }; });
  await mount();
  await h.change('input[type="number"]', '8');
  await h.click('Agregar al inventario');
  assert.match(h.query('[role="alert"]').textContent, /No tiene permiso para ajustar/);
  assert.equal(h.query('input[type="number"]').value, '8');
  assert.equal(h.button('Agregar al inventario').disabled, false);
  assert.equal(hidden, 0);
  assert.deepEqual(saved, []);
  t.mock.method(h.http, 'post', async () => ({ data: { ...producto, existencia: 18 } }));
  await h.click('Agregar al inventario');
  assert.equal(document.querySelector('[role="alert"]'), null);
  assert.equal(saved[0].existencia, 18);
  assert.equal(hidden, 1);
});

test('reabrir con otro producto reinicia cantidad, motivo y errores', async () => {
  await mount();
  await h.change('select', 'Devolución de cliente');
  await h.change('input[type="number"]', '-2');
  await h.click('Agregar al inventario');
  await mount({ show: false });
  await mount({ producto: { id: 88, nombre: 'Nuevo producto', existencia: 21 } });
  assert.equal(h.query('input[type="number"]').value, '');
  assert.equal(h.query('select').value, 'Entrada de mercancía / Proveedor');
  assert.equal(document.querySelector('[role="alert"]'), null);
  assert.match(h.text(), /Nuevo producto/);
  assert.match(h.text(), /Tienes21\+ 0=Quedarán21/);
});

test('cancelar notifica cierre sin mutación ni actualización de existencias', async () => {
  await mount();
  await h.change('input[type="number"]', '100');
  await h.click('Cancelar');
  assert.equal(hidden, 1);
  assert.deepEqual(saved, []);
  assert.equal(h.http.post.mock.callCount(), 0);
});

const conVariantes = {
  id: 7, nombre: 'Taladro', sku: 'TAL', existencia: 9, reservado: 1,
  variantes: [
    { id: 11, nombre: '110V', sku: 'TAL-110', existencia: 6, reservado: 1 },
    { id: 0, nombre: 'Sin variante asignada', sku: '', existencia: 3, reservado: 0 },
  ],
};

test('con inventario por variante exige elegirla antes de poder guardar', async () => {
  await mount({ producto: conVariantes });
  assert.match(h.text(), /Existencia total: 9 uds/);
  assert.equal(h.query('input[type="number"]').disabled, true);
  assert.equal(h.button('Agregar al inventario').disabled, true);
  assert.equal(h.http.post.mock.callCount(), 0);
});

for (const [id, existencia] of [['11', 6], ['0', 3]]) {
  test(`agrega solo a la variante ${id}: muestra sus existencias y la envía al API`, async (t) => {
    t.mock.method(h.http, 'post', async () => ({ data: { id: 7 } }));
    await mount({ producto: conVariantes });
    await h.change('#ajuste-variante', id);
    assert.match(h.text(), new RegExp(`Existencia actual: ${existencia} uds`));
    assert.equal(h.query('input[type="number"]').value, '');
    await h.change('input[type="number"]', '2');
    assert.match(h.text(), new RegExp(`Tienes${existencia}\\+ 2=Quedarán${existencia + 2}`));
    await h.click('Agregar al inventario');
    assert.deepEqual(h.http.post.mock.calls[0].arguments, [
      '/inventario/7/ajuste?empresa_id=1',
      { incremento: 2, motivo: 'Entrada de mercancía / Proveedor', variante_id: Number(id) },
    ]);
  });
}

const TALLA = { id: 6, nombre: 'TALLA', componentes: [{ id: 61, nombre: 'S' }, { id: 62, nombre: 'M' }] };

test('sin atributos propios no ofrece el catálogo de la empresa', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: { asignados: false, atributos: [TALLA], variantes: [] } }));
  await mount();
  assert.doesNotMatch(h.text(), /TALLA|Cargar tallas/);
  assert.equal(document.querySelector('#ajuste-atributo'), null);
  assert.equal(h.query('input[type="number"]').disabled, false);
});

test('si falla la consulta bloquea el ajuste hasta que se reintenta', async t => {
  let intentos = 0;
  t.mock.method(h.http, 'get', async () => {
    if (!intentos++) throw new Error('sin conexión');
    return { data: { asignados: true, atributos: [TALLA], variantes: [] } };
  });
  await mount();
  assert.equal(h.button('Agregar al inventario').disabled, true);
  await h.click('Reintentar');
  assert.match(h.text(), /TALLA/);
});

test('una respuesta tardía de otro producto no modifica el ajuste actual', async t => {
  const anterior = deferred();
  t.mock.method(h.http, 'get', async url => url.includes('/42/') ? anterior.promise :
    { data: { asignados: false, atributos: [] } });
  await mount();
  assert.equal(h.query('input[type="number"]').disabled, true);
  await mount({ producto: { ...producto, id: 99 } });
  await act(async () => anterior.resolve({ data: { asignados: true, atributos: [TALLA] } }));
  assert.doesNotMatch(h.text(), /TALLA/);
});

test('envía solo las opciones que generan variantes y muestra las descriptivas', async t => {
  const material = { id: 8, nombre: 'Material', genera_variante: false, componentes: [{ id: 95, nombre: 'Lona' }] };
  t.mock.method(h.http, 'get', async () => ({ data: { asignados: true, atributos: [TALLA, material], variantes: [] } }));
  t.mock.method(h.http, 'post', async () => ({ data: { ...producto, existencia: 14 } }));
  await mount();
  assert.match(h.text(), /Lona/);
  assert.equal(h.button('Agregar al inventario').disabled, true);
  await h.click(h.button('M'));
  await h.change('input[type="number"]', '4');
  await h.click('Agregar al inventario');
  assert.deepEqual(h.http.post.mock.calls[0].arguments, [
    '/inventario/42/ajuste?empresa_id=1', { incremento: 4, motivo: 'Entrada de mercancía / Proveedor', componentes: [62] },
  ]);
});

test('con talla ya asignada obliga a elegirla y muestra las existencias de esa talla', async (t) => {
  const conTalla = { ...producto, variantes: [{ id: 11, nombre: 'S', sku: 'CAFE-S', existencia: 5, reservado: 1 }] };
  t.mock.method(h.http, 'get', async () => ({
    data: { asignados: true, atributos: [TALLA], variantes: [{ id: 11, componentes: [61], existencia: 5 }] },
  }));
  await mount({ producto: conTalla });
  assert.equal(document.querySelector('#ajuste-atributo'), null);
  assert.equal(document.querySelector('#ajuste-variante'), null);
  assert.equal(h.button('Agregar al inventario').disabled, true);
  await h.click(h.button('S'));
  assert.match(h.text(), /Tienes5\+ 0=Quedarán5/);
});

test('quitar resta unidades sin pasar de lo que no está reservado', async t => {
  t.mock.method(h.http, 'post', async () => ({ data: { ...producto, existencia: 6 } }));
  await mount({ modo: 'quitar' });
  assert.match(h.text(), /Quitar Existencia de Bodega/);
  assert.match(h.text(), /Puedes quitar hasta 7 uds/);
  await h.change('input[type="number"]', '8');
  assert.equal(h.button('Quitar del inventario').disabled, true);
  await h.change('input[type="number"]', '4');
  assert.match(h.text(), /Tienes10− 4=Quedarán6/);
  await h.click('Quitar del inventario');
  assert.deepEqual(h.http.post.mock.calls[0].arguments, [
    '/inventario/42/ajuste?empresa_id=1', { incremento: -4, motivo: 'Venta por fuera de la plataforma' },
  ]);
});

test('quitar por talla usa la variante guardada sin crear ninguna', async t => {
  const variantes = [{ id: 13, nombre: 'M', existencia: 10, reservado: 0 }, { id: 0, nombre: 'Sin variante asignada', existencia: 2, reservado: 0 }];
  t.mock.method(h.http, 'get', async () => ({ data: {
    asignados: true, atributos: [TALLA], variantes: [{ id: 13, componentes: [62] }],
  } }));
  t.mock.method(h.http, 'post', async () => ({ data: producto }));
  await mount({ modo: 'quitar', producto: { ...producto, existencia: 12, reservado: 0, variantes } });
  await h.click(h.button('S'));
  assert.equal(h.button('Quitar del inventario').disabled, true);
  await h.click(h.button('M'));
  await h.change('input[type="number"]', '3');
  await h.click('Quitar del inventario');
  assert.deepEqual(h.http.post.mock.calls[0].arguments[1], {
    incremento: -3, motivo: 'Venta por fuera de la plataforma', variante_id: 13,
  });
});

test('quitar permite retirar las unidades que no tienen talla', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: { asignados: true, atributos: [TALLA], variantes: [] } }));
  t.mock.method(h.http, 'post', async () => ({ data: producto }));
  await mount({ modo: 'quitar', producto: { ...producto, variantes: [{ id: 0, existencia: 2, reservado: 0 }] } });
  await h.click(h.button('Sin variante asignada (2 uds)'));
  await h.change('input[type="number"]', '2');
  await h.click('Quitar del inventario');
  assert.equal(h.http.post.mock.calls[0].arguments[1].variante_id, 0);
});

test('quitar resta del total si el producto tiene tallas pero el stock no está repartido', async t => {
  t.mock.method(h.http, 'get', async () => ({ data: { asignados: true, atributos: [TALLA], variantes: [] } }));
  t.mock.method(h.http, 'post', async () => ({ data: producto }));
  await mount({ modo: 'quitar' });
  await h.change('input[type="number"]', '2');
  await h.click('Quitar del inventario');
  assert.deepEqual(h.http.post.mock.calls[0].arguments[1], { incremento: -2, motivo: 'Venta por fuera de la plataforma' });
});
