import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { useState } from 'react';
import { createFunctionalHarness, sessionKey } from '../../test-utils/functionalHarness.js';

let h, AtributosConfigTab;
const INICIAL = [{ id: 9, id_atributo: 9, nombre: 'talla', total_productos: 1, componentes: [{ id_atributo_componente: 43, nombre: 'm' }] }];

function Tab() {
  const [atributos, setAtributos] = useState(INICIAL);
  return React.createElement(AtributosConfigTab, { atributos, onChange: setAtributos });
}

before(async () => {
  h = await createFunctionalHarness();
  ({ default: AtributosConfigTab } = await h.load('/src/pages/configuracion/components/AtributosConfigTab.jsx'));
});
beforeEach(t => {
  h.begin(t);
  localStorage.setItem(sessionKey, JSON.stringify({ user: { empresa_id: 6 } }));
});
afterEach(() => h.cleanup());
after(() => h?.close());

test('edita el nombre y elimina opciones y atributos en la base de datos', async t => {
  t.mock.method(h.http, 'patch', async () => ({ data: {} }));
  t.mock.method(h.http, 'delete', async () => ({ data: {} }));
  await h.render(React.createElement(Tab));

  await h.click(h.query('[aria-label="Editar atributo talla"]'));
  await h.change('#atributo-editar-nombre', 'Talla');
  await h.click('Guardar Cambios');
  assert.deepEqual(h.http.patch.mock.calls[0].arguments, ['/productos/atributos/9?empresa_id=6', { nombre: 'Talla' }]);

  await h.click(h.query('[aria-label="Eliminar opción m de Talla"]'));
  await h.click('Sí, eliminar');
  assert.equal(h.http.delete.mock.calls[0].arguments[0], '/productos/componentes/43?empresa_id=6');
  assert.equal(document.querySelector('[aria-label="Eliminar opción m de Talla"]'), null);

  await h.click(h.query('[aria-label="Eliminar atributo Talla"]'));
  await h.click('Sí, eliminar');
  assert.equal(h.http.delete.mock.calls[1].arguments[0], '/productos/atributos/9?empresa_id=6');
  assert.match(h.text(), /No se encontraron atributos/);
});

test('si hay unidades conserva el atributo y explica por qué', async t => {
  t.mock.method(h.http, 'delete', async () => { throw { response: { data: { message: 'No se puede eliminar «talla»: todavía hay unidades en Buzo' } } }; });
  await h.render(React.createElement(Tab));
  await h.click(h.query('[aria-label="Eliminar atributo talla"]'));
  await h.click('Sí, eliminar');
  assert.match(h.text(), /todavía hay unidades en Buzo/);
  assert.ok(h.query('[aria-label="Eliminar atributo talla"]'));
});
