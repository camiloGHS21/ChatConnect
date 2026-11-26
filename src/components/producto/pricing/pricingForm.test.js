import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useEffect, useState } from 'react';
import { JSDOM } from 'jsdom';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let dom;
let ssr;
let createRoot;
let PricingCostsForm;
let calculations;
let root;
let container;
let currentForm;
const originalGlobals = new Map();
const compra = [{ id: 1, tipo_calculo: 'PORCENTAJE', porcentaje: 19, nombre: 'IVA Compra' }];
const venta = [
  { id: 2, tipo_calculo: 'PORCENTAJE', porcentaje: 5, nombre: 'IVA Venta' },
  { id: 3, tipo_calculo: 'VALOR_FIJO', valor_fijo: 3000, nombre: 'Impuesto fijo' },
];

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
  ssr = await createSsrLoader();
  ({ default: PricingCostsForm } = await ssr.load('/src/pages/catalogo/crear-producto/components/PricingCostsForm.jsx'));
  calculations = await ssr.load('/src/components/producto/pricing/pricingCalculations.js');
});

after(async () => {
  await ssr?.close();
  dom?.window.close();
  for (const [key, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const mount = async (overrides = {}) => {
  const initial = {
    ...calculations.syncFinancials(85000, 145000, compra, venta),
    impuestos_compra: compra, impuestos_venta: venta, listas_precios: [], retenciones: [],
    ...overrides,
  };
  function Harness() {
    const [formData, setFormData] = useState(initial);
    useEffect(() => { currentForm = formData; }, [formData]);
    return React.createElement(PricingCostsForm, {
      formData,
      updateField: (key, value) => setFormData((prev) => ({ ...prev, [key]: value })),
      catalogs: {},
    });
  }
  await act(async () => root.render(React.createElement(Harness)));
};

const input = (id) => {
  const element = container.querySelector(`#${id}`);
  assert.ok(element, `No se encontró ${id}`);
  return element;
};

const changeInput = async (id, value) => {
  const element = input(id);
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(element, String(value));
    element.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

const closeTo = (value, expected) => assert.ok(Math.abs(value - expected) < 0.02, `${value} != ${expected}`);

test('costo y precio finales ocupan todo el ancho de su grupo y la utilidad bruta no se duplica', async () => {
  await mount();
  for (const id of ['costo_final_input', 'precio_final_venta_input']) {
    const group = input(id).closest('.input-group');
    assert.ok(group.classList.contains('w-100'));
    assert.equal(group.style.maxWidth, '');
    assert.ok(!group.classList.contains('input-group-sm'));
  }
  const labels = [...container.querySelectorAll('span')].filter((el) => el.textContent.trim() === 'Utilidad Bruta');
  assert.equal(labels.length, 1);
  assert.equal(container.querySelectorAll('#precio_final_venta_input').length, 1);
  assert.ok(input('precio_final_venta_input').closest('.row').contains(input('margen_final_input')));
});

test('crear producto solo permite seleccionar impuestos configurados', async () => {
  await mount();
  assert.ok(!container.textContent.includes('Crear Impuesto'));
  assert.ok(!container.textContent.includes('Crear nuevo impuesto'));
  assert.equal(container.querySelector('#producto-impuesto-compra option[value="CREATE_NEW"]'), null);
  assert.equal(container.querySelector('#producto-impuesto-venta option[value="CREATE_NEW"]'), null);
});

test('sin catálogo de listas no marca falsamente una lista como ya cargada', async () => {
  await mount();
  const selector = [...container.querySelectorAll('select')]
    .find((element) => element.textContent.includes('Crear nueva lista de precios'));
  assert.ok(selector);
  assert.equal(selector.value, '');
  assert.ok(selector.textContent.includes('No hay listas disponibles'));
  assert.ok(!container.textContent.includes('Esta lista ya está cargada'));
  const addButton = [...container.querySelectorAll('button')]
    .find((button) => button.textContent.includes('Agregar Lista'));
  assert.equal(addButton.disabled, true);
});

test('margen primero y precio con redondeo después, dentro de la tarjeta de venta junto a costos', async () => {
  await mount();
  const margin = input('margen_final_input');
  const price = input('precio_final_venta_input');
  assert.ok(margin.compareDocumentPosition(price) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  const salesCard = price.closest('.card');
  assert.ok(salesCard.textContent.includes('Precios de Venta al Público'));
  const purchaseCard = input('costo_final_input').closest('.card');
  assert.equal(salesCard.closest('.row'), purchaseCard.closest('.row'));
  assert.ok(price.closest('.input-group').querySelector('button').textContent.includes('Redondear'));
});

test('distingue margen base y margen final con impuestos de compra y venta diferentes', async () => {
  await mount();
  assert.ok(container.textContent.includes('Margen de Utilidad Base (%)'));
  assert.ok(container.textContent.includes('70.59%'));
  assert.equal(currentForm.precio_impuesto, 155250);
  assert.equal(currentForm.costo_impuesto, 101150);
  closeTo(Number(input('margen_final_input').value), (54100 / 85000) * 100);
});

test('editar el margen final recalcula precio, base y utilidades conservando los impuestos', async () => {
  await mount();
  await changeInput('margen_final_input', '50');
  assert.equal(currentForm.precio_impuesto, 143650);
  closeTo(currentForm.precio_base, (143650 - 3000) / 1.05);
  assert.equal(currentForm.utilidad_bruta, 42500);
  assert.equal(currentForm.ganancia_final, 42500);
  assert.deepEqual(currentForm.impuestos_venta, venta);
  assert.equal(input('precio_final_venta_input').value, '143650');
});

test('editar el precio final actualiza el margen y la base inversa', async () => {
  await mount();
  await changeInput('precio_final_venta_input', '180000');
  assert.equal(currentForm.precio_impuesto, 180000);
  closeTo(currentForm.precio_base, (180000 - 3000) / 1.05);
  closeTo(Number(input('margen_final_input').value), ((180000 - 101150) / 85000) * 100);
});

test('editar el costo final actualiza ambos márgenes y las utilidades', async () => {
  await mount();
  await changeInput('costo_final_input', '110000');
  assert.equal(currentForm.costo_impuesto, 110000);
  closeTo(currentForm.costo_base, 110000 / 1.19);
  closeTo(Number(input('margen_final_input').value), ((155250 - 110000) / (110000 / 1.19)) * 100);
});

test('redondear el precio final conserva el cálculo inverso y actualiza su margen', async () => {
  await mount();
  const button = input('precio_final_venta_input').closest('.input-group').querySelector('button');
  await act(async () => button.click());
  assert.equal(currentForm.precio_impuesto, 155300);
  closeTo(Number(input('margen_final_input').value), ((155300 - 101150) / 85000) * 100);
});

test('sin costo el margen queda en cero y deshabilitado, sin NaN ni infinito', async () => {
  await mount({ costo_base: 0, costo_impuesto: 0 });
  assert.equal(input('margen_final_input').value, '0');
  assert.equal(input('margen_final_input').disabled, true);
  assert.ok(!container.textContent.includes('NaN'));
  assert.ok(!container.textContent.includes('Infinity'));
});

test('el margen bruto compara la utilidad final contra el costo base', () => {
  assert.equal(calculations.calculateGrossUtilityMargin(85000, 101150, 172550), 84);
  assert.equal(calculations.calculatePriceByGrossUtilityMargin(100, 119, 50), 169);
  assert.equal(calculations.calculatePriceByGrossUtilityMargin(100, 119, -20), 99);
  assert.equal(calculations.calculatePriceByGrossUtilityMargin(0, 119, 25), 119);
});
