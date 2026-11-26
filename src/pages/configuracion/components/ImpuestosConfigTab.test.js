import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { createSsrLoader } from '../../../test-utils/viteSsr.js';

let dom;
let loader;
let createRoot;
let ImpuestosConfigTab;
let root;
let container;
const originalGlobals = new Map();

before(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    originalGlobals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  ({ createRoot } = await import('react-dom/client'));
  loader = await createSsrLoader();
  ({ default: ImpuestosConfigTab } = await loader.load('/src/pages/configuracion/components/ImpuestosConfigTab.jsx'));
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
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.querySelectorAll('.modal-backdrop').forEach((element) => element.remove());
  container.remove();
});

const change = async (selector, value) => {
  const element = document.body.querySelector(selector);
  assert.ok(element, selector);
  const prototype = element.tagName === 'SELECT'
    ? dom.window.HTMLSelectElement.prototype
    : dom.window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
  await act(async () => {
    setter.call(element, String(value));
    element.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
};

test('Configuración contiene el botón y crea un impuesto porcentual', async (t) => {
  const calls = [];
  const onCreateImpuesto = t.mock.fn(async (payload) => {
    calls.push(payload);
    return { id: 9, ...payload };
  });
  await act(async () => root.render(React.createElement(ImpuestosConfigTab, {
    impuestos: [],
    onCreateImpuesto,
    onUpdateImpuesto: () => {},
  })));

  const createButton = [...container.querySelectorAll('button')]
    .find((button) => button.textContent.includes('Nuevo Impuesto'));
  assert.ok(createButton);
  await act(async () => createButton.click());
  await change('#config-impuesto-codigo', 'iva5');
  await change('#config-impuesto-nombre', 'IVA Especial 5%');
  await change('#config-impuesto-porcentaje', '5');

  const form = document.body.querySelector('#config-impuesto-nombre').closest('form');
  await act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    codigo: 'IVA5',
    nombre: 'IVA Especial 5%',
    tipo: 'PORCENTAJE',
    porcentaje: 5,
    valor: 0,
  });
});

test('Configuración crea impuestos de valor fijo sin porcentaje', async (t) => {
  let payload;
  await act(async () => root.render(React.createElement(ImpuestosConfigTab, {
    impuestos: [],
    onCreateImpuesto: t.mock.fn(async (data) => { payload = data; return { id: 10, ...data }; }),
    onUpdateImpuesto: () => {},
  })));
  const createButton = [...container.querySelectorAll('button')]
    .find((button) => button.textContent.includes('Nuevo Impuesto'));
  await act(async () => createButton.click());
  await change('#config-impuesto-nombre', 'Impuesto ambiental');
  await change('#config-impuesto-tipo', 'VALOR_FIJO');
  await change('#config-impuesto-valor', '2500');
  const form = document.body.querySelector('#config-impuesto-nombre').closest('form');
  await act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(payload.tipo, 'VALOR_FIJO');
  assert.equal(payload.porcentaje, 0);
  assert.equal(payload.valor, 2500);
});
