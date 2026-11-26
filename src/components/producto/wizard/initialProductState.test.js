import test from 'node:test';
import assert from 'node:assert/strict';
import getInitialProductState, { getInitialProductState as estadoInicial } from './initialProductState.js';
import { validateAllProductData } from './productValidation.js';

test('Expone el estado inicial como export nombrado y como export por defecto', () => {
  assert.equal(typeof estadoInicial, 'function');
  assert.equal(getInitialProductState, estadoInicial);
});

test('Usa el código interno recibido y lo deja vacío por defecto', () => {
  assert.equal(estadoInicial('PRD-0042').codigo_interno, 'PRD-0042');
  assert.equal(estadoInicial('').codigo_interno, '');
  assert.equal(estadoInicial().codigo_interno, '');
});

test('Devuelve una instancia nueva e independiente en cada llamada', () => {
  const primero = estadoInicial('PRD-0001');
  const segundo = estadoInicial('PRD-0001');

  assert.notEqual(primero, segundo);
  for (const clave of ['imagenes', 'impuestos_compra', 'impuestos_venta', 'listas_precios', 'retenciones', 'variantes', 'atributos_asignados', 'referencias', 'codigos_barras', 'proveedores', 'etiquetas']) {
    assert.notEqual(primero[clave], segundo[clave], clave);
  }

  primero.imagenes.push({ id: 99 });
  primero.variantes[0].sku = 'MODIFICADO';

  assert.equal(segundo.imagenes.length, 2);
  assert.equal(segundo.variantes[0].sku, 'VAR-AMA-20V');
});

test('Incluye las secciones del asistente con los tipos esperados', () => {
  const estado = estadoInicial('PRD-0001');
  const secciones = {
    codigo_interno: 'string',
    nombre: 'string',
    referencia: 'string',
    categoria_id: 'string',
    descripcion_corta: 'string',
    descripcion_larga: 'string',
    estado_producto: 'string',
    estado_publicacion: 'string',
    costo_base: 'number',
    precio_base: 'number',
    utilidad_valor: 'number',
    ganancia_final: 'number',
    utilidad_bruta: 'number',
    utilidad_porcentaje: 'number',
    maneja_inventario: 'boolean',
    tipo_inventario_id: 'string',
    stock_minimo: 'number',
    stock_maximo: 'number',
    existencia_inicial: 'number',
    titulo_seo: 'string',
    slug: 'string',
    descripcion_seo: 'string',
    palabras_clave: 'string',
    indexable: 'boolean',
  };

  for (const [clave, tipo] of Object.entries(secciones)) {
    assert.equal(typeof estado[clave], tipo, clave);
  }

  for (const clave of ['impuestos_compra', 'impuestos_venta', 'listas_precios', 'retenciones', 'referencias', 'codigos_barras', 'proveedores', 'atributos_asignados', 'variantes', 'imagenes', 'etiquetas']) {
    assert.ok(Array.isArray(estado[clave]), clave);
  }

  assert.equal(estado.maneja_inventario, true);
  assert.equal(estado.indexable, true);
  assert.deepEqual(estado.retenciones, []);
});

test('Mantiene la coherencia numérica entre costos, impuestos y utilidad', () => {
  const estado = estadoInicial('PRD-0001');
  assert.equal(estado.costo_impuesto, estado.costo_base);
  assert.equal(estado.precio_impuesto, estado.precio_base);
  assert.equal(estado.utilidad_valor, estado.precio_base - estado.costo_base);
  assert.equal(estado.utilidad_bruta, estado.precio_impuesto - estado.costo_impuesto);
  assert.equal(estado.ganancia_final, estado.utilidad_bruta);
  assert.equal(Number((estado.utilidad_bruta / estado.costo_impuesto * 100).toFixed(2)), estado.utilidad_porcentaje);
});

test('No asigna impuestos simulados al crear un producto', () => {
  const estado = estadoInicial('PRD-0001');
  assert.deepEqual(estado.impuestos_compra, []);
  assert.deepEqual(estado.impuestos_venta, []);
});

test('Las listas de precios empiezan vacías y no contienen registros simulados', () => {
  const estado = estadoInicial('PRD-0001');
  assert.deepEqual(estado.listas_precios, []);
});

test('El inventario inicial respeta los límites declarados', () => {
  const estado = estadoInicial('PRD-0001');

  assert.ok(estado.stock_maximo > estado.stock_minimo);
  assert.ok(estado.existencia_inicial >= 0);
  assert.ok(estado.existencia_inicial <= estado.stock_maximo);
});

test('Las variantes tienen SKU único y combinación descriptiva', () => {
  const estado = estadoInicial('PRD-0001');
  const skus = estado.variantes.map((variante) => variante.sku);

  assert.ok(estado.variantes.length >= 1);
  assert.equal(new Set(skus).size, skus.length);
  for (const variante of estado.variantes) {
    assert.ok(variante.sku.trim().length > 0);
    assert.ok(variante.combinacion.trim().length > 0);
    assert.equal(variante.estado, 'activo');
  }
});

test('Los atributos asignados declaran sus componentes seleccionados', () => {
  const estado = estadoInicial('PRD-0001');
  const codigos = estado.atributos_asignados.map((atributo) => atributo.codigo);

  assert.ok(estado.atributos_asignados.length >= 1);
  assert.equal(new Set(codigos).size, codigos.length);
  for (const atributo of estado.atributos_asignados) {
    assert.ok(atributo.componentes_seleccionados.length > 0, atributo.nombre);
  }
});

test('Solo una imagen del catálogo queda marcada como principal', () => {
  const estado = estadoInicial('PRD-0001');
  const principales = estado.imagenes.filter((imagen) => imagen.principal);
  const ids = estado.imagenes.map((imagen) => imagen.id);

  assert.equal(principales.length, 1);
  assert.equal(new Set(ids).size, ids.length);
  for (const imagen of estado.imagenes) {
    assert.match(imagen.url, /^https:\/\//);
    assert.ok(imagen.nombre.trim().length > 0);
  }
});

test('El estado inicial es un producto válido para todo el asistente', () => {
  const resultado = validateAllProductData(estadoInicial('PRD-0001'));

  assert.deepEqual(resultado, { isValid: true, firstInvalidStep: null, errors: {}, message: null });
});
