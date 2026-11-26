import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useEffect, useState } from 'react';
import { JSDOM } from 'jsdom';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let dom;
let loader;
let createRoot;
let RetencionesCard;
let root;
let container;
let currentForm;
let setForm;
let setCatalog;
let writes;
const originalGlobals = new Map();
// Fixtures del catálogo recibido por props; no se usan en la aplicación.
const catalog = [
  { id: 21, nombre: 'Retención porcentual', tipo: 'PORCENTAJE', porcentaje: '2.5' },
  { id: 22, nombre: 'Retención fija', tipo: 'VALOR_FIJO', valor_fijo: '1350.75' },
];
const officialCatalog = [
  { id: 31, nombre: 'Pago de prueba', codigo: 'PRUEBA-PAGO', tipo: 'PORCENTAJE', porcentaje: 2.5,
    base_calculo: 'PAGO', base_minima_uvt: 10, seleccionable: true, estado: 'activo',
    condicion: 'Verificar las condiciones tributarias de las partes.', norma: 'Norma de prueba',
    fuente_url: 'https://www.dian.gov.co/' },
  { id: 32, nombre: 'IVA de prueba', codigo: 'PRUEBA-IVA', tipo: 'PORCENTAJE', porcentaje: 15,
    base_calculo: 'IVA', base_minima_uvt: 2, seleccionable: true },
  { id: 33, nombre: 'AIU de prueba', codigo: 'PRUEBA-AIU', tipo: 'PORCENTAJE', porcentaje: 1,
    base_calculo: 'AIU', base_minima_uvt: null, seleccionable: true },
];
const assigned = {
  id: 21, retencion_id: '21', nombre_retencion: catalog[0].nombre,
  tipo: 'PORCENTAJE', porcentaje: 2.5, valor_fijo: null, estado: 'activo',
};

before(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    originalGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  ({ createRoot } = await import('react-dom/client'));
  loader = await createSsrLoader();
  ({ default: RetencionesCard } = await loader.load('/src/components/producto/pricing/RetencionesCard.jsx'));
});

after(async () => {
  await loader?.close();
  dom?.window.close();
  for (const [key, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

beforeEach(() => {
  writes = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function Harness({ overrides, items }) {
    const [formData, updateForm] = useState({ precio_base: 145000, costo_base: 85000, retenciones: [], ...overrides });
    const [withholdingsCatalog, updateCatalog] = useState(items);
    useEffect(() => {
      currentForm = formData;
      setForm = updateForm;
      setCatalog = updateCatalog;
    }, [formData]);
    return React.createElement(RetencionesCard, {
      formData, withholdingsCatalog,
      updateField: (key, value) => {
        writes.push([key, value]);
        updateForm(prev => ({ ...prev, [key]: value }));
      },
    });
}

const mount = async (overrides = {}, items = catalog) => {
  await act(async () => root.render(React.createElement(Harness, { overrides, items })));
};
const selects = () => [...container.querySelectorAll('select')];
const addButton = () => [...container.querySelectorAll('button')].find(button => button.textContent.includes('Agregar'));
const selectWithholding = async (value) => {
  await act(async () => {
    selects()[0].value = String(value);
    selects()[0].dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
};
const add = async () => act(async () => addButton().click());
const changeRate = async value => {
  const input = container.querySelector('#producto-retencion-tarifa');
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, String(value));
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

for (const price of [0, 145000, 499999, 500000, 600000]) {
  test(`permite asignar una tarifa del catálogo con precio ${price}`, async () => {
    await mount({ precio_base: price });
    assert.equal(selects()[0].disabled, false);
    assert.equal(selects()[1].disabled, false);
    assert.equal(container.querySelector('input[type="number"]').disabled, false);
    assert.equal(addButton().disabled, true);
    await selectWithholding(21);
    assert.equal(selects()[1].value, 'PORCENTAJE');
    assert.equal(container.querySelector('input[type="number"]').value, '2.5');
    assert.equal(addButton().disabled, false);
    await add();
    assert.deepEqual(currentForm.retenciones.map(({ id: _id, ...ret }) => ret), [{
      retencion_id: '21', nombre_retencion: catalog[0].nombre,
      tipo: 'PORCENTAJE', porcentaje: 2.5, valor_fijo: null, estado: 'activo',
    }]);
    assert.equal(selects()[0].value, '');
  });
}

test('conserva asignaciones al abrir y al cambiar precios en ambas direcciones', async () => {
  await mount({ retenciones: [assigned] });
  for (const price of [900000, 1000, 0]) {
    await act(async () => setForm(prev => ({ ...prev, precio_base: price, costo_base: price, precio_impuesto: price })));
    assert.deepEqual(currentForm.retenciones, [assigned]);
    assert.ok(container.textContent.includes(assigned.nombre_retencion));
  }
  assert.deepEqual(writes, []);
});

test('seleccionar valor fijo conserva la tarifa del catálogo y limpia el porcentaje anterior', async () => {
  await mount();
  await selectWithholding(21);
  await selectWithholding(22);
  assert.equal(selects()[1].value, 'VALOR_FIJO');
  assert.equal(container.querySelector('input[type="number"]').value, '1350.75');
  await add();
  assert.equal(currentForm.retenciones[0].valor_fijo, 1350.75);
  assert.equal(currentForm.retenciones[0].porcentaje, null);
});

test('impide duplicados pero permite quitar una asignación explícitamente', async () => {
  await mount({ retenciones: [assigned] });
  assert.equal(selects()[0].querySelector('option[value="21"]').disabled, true);
  await selectWithholding(21);
  assert.equal(addButton().disabled, true);
  await add();
  assert.deepEqual(currentForm.retenciones, [assigned]);
  await act(async () => container.querySelector('button[aria-label^="Eliminar retención"]').click());
  assert.deepEqual(currentForm.retenciones, []);
  assert.equal(writes.length, 1);
});

test('no inventa opciones ni permite agregar sin catálogo', async () => {
  await mount({}, []);
  assert.equal(selects()[0].options.length, 1);
  assert.equal(addButton().disabled, true);
  const empty = [...container.querySelectorAll('[role="alert"]')].find(alert => alert.textContent.includes('No hay retenciones disponibles'));
  assert.ok(empty);
  assert.equal(empty.querySelector('a').getAttribute('href'), '/configuracion/precios/retenciones');
  assert.equal(empty.querySelector('a').textContent.trim(), 'Retenciones');
  assert.deepEqual(writes, []);
});

test('rechaza una selección que ya no existe en el catálogo recibido', async () => {
  await mount();
  await selectWithholding(21);
  await act(async () => setCatalog([]));
  await add();
  assert.deepEqual(currentForm.retenciones, []);
  assert.deepEqual(writes, []);
});

test('informa condiciones de la operación y enlaza la ruta real sin abandonar el formulario', async () => {
  await mount();
  const notice = container.querySelector('[role="alert"]');
  assert.match(notice.textContent, /no liquida retenciones ni depende de su precio unitario/);
  for (const condition of ['operación', 'concepto', 'base gravable', 'cuantías mínimas', 'condiciones tributarias']) {
    assert.ok(notice.textContent.includes(condition));
  }
  const link = notice.querySelector('a');
  assert.equal(link.getAttribute('href'), '/configuracion/precios/retenciones');
  assert.equal(link.textContent.trim(), 'Retenciones');
  assert.ok(!container.querySelector('.card-title').parentElement.textContent.includes('ReteICA'));
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
});

for (const [id, base, description, rate, minimum] of [
  [31, 'PAGO', 'porcentaje del pago o abono en cuenta', 2.5, '10 UVT'],
  [32, 'IVA', 'porcentaje del IVA, no del precio del producto', 15, '2 UVT'],
  [33, 'AIU', 'porcentaje sobre AIU, no sobre el pago total', 1, 'Consultar norma'],
]) {
  test(`muestra base ${base}, mínimo UVT y asigna el porcentaje oficial sin liquidar`, async () => {
    await mount({}, officialCatalog);
    await selectWithholding(id);
    const details = container.querySelector('[role="status"]');
    assert.ok(details.textContent.includes(`Base de cálculo: ${base}`));
    assert.ok(details.textContent.includes(description));
    assert.ok(details.textContent.includes(`Base mínima: ${minimum}`));
    assert.equal(selects()[1].disabled, true);
    assert.equal(selects()[1].value, 'PORCENTAJE');
    assert.equal(container.querySelector('input[type="number"]').readOnly, true);
    assert.equal(Number(container.querySelector('input[type="number"]').value), rate);
    await add();
    assert.equal(currentForm.retenciones[0].tipo, 'PORCENTAJE');
    assert.equal(currentForm.retenciones[0].porcentaje, rate);
    assert.equal(currentForm.retenciones[0].valor_fijo, null);
    assert.equal(currentForm.precio_base, 145000);
    assert.deepEqual(writes.map(([field]) => field), ['retenciones']);
  });
}

test('muestra condición, norma y enlace a la fuente oficial de la selección', async () => {
  await mount({}, officialCatalog);
  await selectWithholding(31);
  const details = container.querySelector('[role="status"]');
  assert.ok(details.textContent.includes(officialCatalog[0].condicion));
  assert.ok(details.textContent.includes(officialCatalog[0].norma));
  const source = details.querySelector('a');
  assert.equal(source.href, officialCatalog[0].fuente_url);
  assert.equal(source.target, '_blank');
  assert.equal(source.rel, 'noopener noreferrer');
});

test('no convierte mínimo UVT nulo en cero y conserva el cero explícito', async () => {
  await mount({}, [{ ...officialCatalog[0], porcentaje: 0, base_minima_uvt: 0 }]);
  await selectWithholding(31);
  assert.match(container.querySelector('[role="status"]').textContent, /Base mínima: 0 UVT/);
  await add();
  assert.equal(currentForm.retenciones[0].porcentaje, 0);
});

for (const fuente_url of ['javascript:alert(1)', 'data:text/html,prueba', 'no es una URL', null]) {
  test(`no enlaza una fuente inválida: ${fuente_url}`, async () => {
    await mount({}, [{ ...officialCatalog[0], fuente_url }]);
    await selectWithholding(31);
    const details = container.querySelector('[role="status"]');
    assert.equal(details.querySelector('a'), null);
    assert.match(details.textContent, /Fuente no disponible/);
  });
}

test('sin metadata mantiene edición legacy del tipo y de la tarifa', async () => {
  await mount({}, [{ id: 40, nombre: 'Legacy sin metadata', codigo: null }]);
  await selectWithholding(40);
  assert.equal(selects()[1].disabled, false);
  assert.equal(container.querySelector('input[type="number"]').readOnly, false);
  await changeRate(3.75);
  await add();
  assert.equal(currentForm.retenciones[0].porcentaje, 3.75);
  await act(async () => setForm(prev => ({ ...prev, retenciones: [] })));
  await selectWithholding(40);
  await act(async () => {
    selects()[1].value = 'VALOR_FIJO';
    selects()[1].dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  await changeRate(1250);
  await add();
  assert.equal(currentForm.retenciones[0].tipo, 'VALOR_FIJO');
  assert.equal(currentForm.retenciones[0].valor_fijo, 1250);
});

test('ignora intentos de editar tarifa o convertir a valor fijo una tasa oficial', async () => {
  await mount({}, officialCatalog);
  await selectWithholding(32);
  await act(async () => {
    selects()[1].value = 'VALOR_FIJO';
    selects()[1].dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  await changeRate(99);
  await add();
  assert.equal(currentForm.retenciones[0].tipo, 'PORCENTAJE');
  assert.equal(currentForm.retenciones[0].porcentaje, 15);
  assert.equal(currentForm.retenciones[0].valor_fijo, null);
});

test('usa la tarifa oficial vigente si el catálogo cambia después de seleccionar', async () => {
  await mount({}, officialCatalog);
  await selectWithholding(32);
  await act(async () => setCatalog(officialCatalog.map(item => item.id === 32 ? { ...item, porcentaje: 10 } : item)));
  assert.equal(container.querySelector('input[type="number"]').value, '10');
  await add();
  assert.equal(currentForm.retenciones[0].porcentaje, 10);
});

for (const override of [
  { seleccionable: false }, { estado: 'inactivo' }, { porcentaje: null },
  { porcentaje: NaN }, { porcentaje: 101 }, { base_calculo: 'ESPECIAL' },
]) {
  test(`bloquea referencias o tasas no disponibles: ${Object.entries(override).map(([key, value]) => `${key}=${String(value)}`).join(', ')}`, async () => {
    await mount({}, [{ ...officialCatalog[0], ...override }]);
    const option = selects()[0].querySelector('option[value="31"]');
    assert.equal(option.disabled, true);
    assert.match(option.textContent, /No seleccionable/);
    // Incluso un evento sintético que fuerce la opción no puede asignarla.
    await selectWithholding(31);
    assert.equal(addButton().disabled, true);
    if ('porcentaje' in override && (override.porcentaje == null || Number.isNaN(override.porcentaje))) {
      assert.equal(container.querySelector('input[type="number"]').value, '');
    }
    await add();
    assert.deepEqual(currentForm.retenciones, []);
    assert.deepEqual(writes, []);
  });
}

test('revalida disponibilidad al agregar si el registro deja de ser seleccionable', async () => {
  await mount({}, officialCatalog);
  await selectWithholding(31);
  await act(async () => setCatalog([{ ...officialCatalog[0], seleccionable: false }]));
  assert.equal(addButton().disabled, true);
  await add();
  assert.deepEqual(currentForm.retenciones, []);
  assert.deepEqual(writes, []);
});
