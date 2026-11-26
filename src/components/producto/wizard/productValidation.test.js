import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateStep,
  validateStep1,
  validateStep2,
  validateStep3,
  validateStep4,
  validateStep5,
  validateAllProductData,
} from './productValidation.js';

const repetir = (caracter, veces) => caracter.repeat(veces);

const productoValido = () => ({
  codigo_interno: 'PRD-0001',
  nombre: 'Taladro percutor 20V',
  categoria_id: '1',
  costo_base: 85000,
  precio_base: 145000,
  maneja_inventario: true,
  stock_minimo: 5,
  stock_maximo: 100,
  existencia_inicial: 10,
  variantes: [{ sku: 'VAR-001' }, { sku: 'VAR-002' }],
  titulo_seo: 'Taladro percutor 20V MAX | Tienda oficial',
});

test('validateStep1 exige un nombre de producto', () => {
  const vacio = validateStep1({});
  assert.equal(vacio.isValid, false);
  assert.equal(vacio.errors.nombre, 'El nombre del producto es obligatorio.');

  const soloEspacios = validateStep1({ nombre: '    ', categoria_id: '1' });
  assert.equal(soloEspacios.errors.nombre, 'El nombre del producto es obligatorio.');
});

test('validateStep1 aplica los límites de longitud del nombre', () => {
  assert.equal(validateStep1({ nombre: 'AB', categoria_id: '1' }).errors.nombre, 'El nombre debe tener al menos 3 caracteres.');
  assert.equal(validateStep1({ nombre: repetir('A', 251), categoria_id: '1' }).errors.nombre, 'El nombre no puede superar los 250 caracteres.');
  assert.equal(validateStep1({ nombre: repetir('A', 250), categoria_id: '1' }).isValid, true);
  assert.equal(validateStep1({ nombre: 'ABC', categoria_id: '1' }).isValid, true);
  assert.equal(validateStep1({ nombre: '  ABC  ', categoria_id: '1' }).isValid, true);
});

test('validateStep1 aplica el límite de 100 caracteres del código interno', () => {
  assert.equal(validateStep1({ nombre: 'Taladro', categoria_id: '1', codigo_interno: repetir('9', 100) }).isValid, true);
  const resultado = validateStep1({ nombre: 'Taladro', categoria_id: '1', codigo_interno: repetir('9', 101) });
  assert.equal(resultado.errors.codigo_interno, 'El código interno no puede superar 100 caracteres.');
});

test('validateStep1 exige la categoría principal y acepta identificadores textuales', () => {
  const sinCategoria = validateStep1({ nombre: 'Taladro' });
  assert.equal(sinCategoria.errors.categoria_id, 'Debes seleccionar una categoría principal.');

  assert.equal(validateStep1({ nombre: 'Taladro', categoria_id: '' }).isValid, false);
  assert.equal(validateStep1({ nombre: 'Taladro', categoria_id: '   ' }).isValid, false);
  assert.equal(validateStep1({ nombre: 'Taladro', categoria_id: 0 }).isValid, false);
  assert.equal(validateStep1({ nombre: 'Taladro', categoria_id: '0' }).isValid, true);
  assert.equal(validateStep1({ nombre: 'Taladro', categoria_id: 12 }).isValid, true);
});

test('validateStep1 reporta todos los errores y expone el primero como mensaje', () => {
  const resultado = validateStep1({ nombre: '' });

  assert.equal(resultado.isValid, false);
  assert.deepEqual(Object.keys(resultado.errors), ['nombre', 'categoria_id']);
  assert.equal(resultado.message, resultado.errors.nombre);

  const valido = validateStep1(productoValido());
  assert.equal(valido.isValid, true);
  assert.deepEqual(valido.errors, {});
  assert.equal(valido.message, null);
});

test('validateStep2 rechaza costos y precios negativos o no numéricos', () => {
  const negativo = validateStep2({ costo_base: -1, precio_base: 1000 });
  assert.equal(negativo.errors.costo_base, 'El costo base no puede ser negativo.');

  assert.equal(validateStep2({ costo_base: '', precio_base: 1000 }).errors.costo_base, 'El costo base no puede ser negativo.');
  assert.equal(validateStep2({ costo_base: 'abc', precio_base: 1000 }).errors.costo_base, 'El costo base no puede ser negativo.');
  assert.equal(validateStep2({ costo_base: 0, precio_base: 1000 }).isValid, true);
  assert.equal(validateStep2({ costo_base: '85000.50', precio_base: 145000 }).isValid, true);
});

test('validateStep2 exige un precio de venta superior a cero', () => {
  const cero = validateStep2({ costo_base: 1000, precio_base: 0 });
  assert.equal(cero.errors.precio_base, 'El precio base de venta debe ser superior a 0.');

  assert.equal(validateStep2({ costo_base: 1000, precio_base: -5 }).errors.precio_base, 'El precio base no puede ser negativo.');
  assert.equal(validateStep2({ costo_base: 1000 }).errors.precio_base, 'El precio base no puede ser negativo.');
  assert.equal(validateStep2({ costo_base: 1000, precio_base: 0.5 }).isValid, true);
});

test('validateStep2 valida el porcentaje de las retenciones porcentuales', () => {
  const fueraDeRango = validateStep2({
    costo_base: 1000,
    precio_base: 2000,
    retenciones: [{ tipo: 'PORCENTAJE', porcentaje: 150 }, { tipo: 'PORCENTAJE', porcentaje: -1 }],
  });
  assert.equal(fueraDeRango.errors.retencion_0, 'El porcentaje debe estar entre 0 y 100%.');
  assert.equal(fueraDeRango.errors.retencion_1, 'El porcentaje debe estar entre 0 y 100%.');

  assert.equal(validateStep2({ costo_base: 1000, precio_base: 2000, retenciones: [{ tipo: 'PORCENTAJE', porcentaje: 100 }] }).isValid, true);
  assert.equal(validateStep2({ costo_base: 1000, precio_base: 2000, retenciones: [{ tipo: 'PORCENTAJE', porcentaje: 0 }] }).isValid, true);
});

test('validateStep2 omite las retenciones por valor fijo y los formatos no admitidos', () => {
  const resultado = validateStep2({
    costo_base: 1000,
    precio_base: 2000,
    retenciones: [{ tipo: 'VALOR', porcentaje: 999 }, { tipo: 'PORCENTAJE' }],
  });

  assert.equal(resultado.isValid, false);
  assert.deepEqual(Object.keys(resultado.errors), ['retencion_1']);
});

test('validateStep2 ignora las retenciones cuando no es un arreglo', () => {
  assert.equal(validateStep2({ costo_base: 1000, precio_base: 2000, retenciones: null }).isValid, true);
  assert.equal(validateStep2({ costo_base: 1000, precio_base: 2000, retenciones: 'nada' }).isValid, true);
});

test('validateStep3 no valida inventario cuando el producto no lo maneja', () => {
  const resultado = validateStep3({ maneja_inventario: false, stock_minimo: 'abc', stock_maximo: -9, existencia_inicial: 'x' });

  assert.equal(resultado.isValid, true);
  assert.deepEqual(resultado.errors, {});
});

test('validateStep3 compara existencias mínimas y máximas', () => {
  const resultado = validateStep3({ maneja_inventario: true, stock_minimo: 5, stock_maximo: 2 });
  assert.equal(resultado.isValid, false);
  assert.match(resultado.errors.stock_maximo, /Las existencias máximas \(2\) no pueden ser inferiores a las existencias mínimas \(5\)\./);

  assert.equal(validateStep3({ maneja_inventario: true, stock_minimo: 5, stock_maximo: 5 }).isValid, true);
  assert.equal(validateStep3({ maneja_inventario: true, stock_minimo: '5', stock_maximo: '2' }).isValid, false);
});

test('validateStep3 rechaza existencias negativas o ausentes', () => {
  const negativas = validateStep3({ maneja_inventario: true, stock_minimo: -3, stock_maximo: -2 });
  assert.equal(negativas.errors.stock_minimo, 'Las existencias mínimas no pueden ser negativas.');
  assert.equal(negativas.errors.stock_maximo, 'Las existencias máximas no pueden ser negativas.');

  const ausentes = validateStep3({ maneja_inventario: true });
  assert.equal(ausentes.errors.stock_minimo, 'Las existencias mínimas no pueden ser negativas.');
  assert.equal(ausentes.errors.stock_maximo, 'Las existencias máximas no pueden ser negativas.');
});

test('validateStep3 rechaza una existencia inicial negativa', () => {
  const resultado = validateStep3({ maneja_inventario: true, stock_minimo: 0, stock_maximo: 10, existencia_inicial: -3 });
  assert.equal(resultado.errors.existencia_inicial, 'La existencia inicial no puede ser negativa.');

  assert.equal(validateStep3({ maneja_inventario: true, stock_minimo: 0, stock_maximo: 10, existencia_inicial: 0 }).isValid, true);
  assert.equal(validateStep3({ maneja_inventario: true, stock_minimo: 0, stock_maximo: 10, existencia_inicial: '' }).isValid, true);
});

test('validateStep3 exige SKU en cada variante', () => {
  const resultado = validateStep3({ maneja_inventario: false, variantes: [{ sku: 'VAR-001' }, { sku: '   ' }, { sku: null }, {}] });

  assert.equal(resultado.isValid, false);
  assert.deepEqual(Object.keys(resultado.errors), ['variante_sku_1', 'variante_sku_2', 'variante_sku_3']);
  assert.equal(resultado.errors.variante_sku_1, 'La variante #2 requiere un SKU válido.');
  assert.equal(resultado.errors.variante_sku_3, 'La variante #4 requiere un SKU válido.');
  assert.equal(resultado.message, resultado.errors.variante_sku_1);
});

test('validateStep3 ignora las variantes cuando no es un arreglo', () => {
  assert.equal(validateStep3({ maneja_inventario: false, variantes: null }).isValid, true);
  assert.equal(validateStep3({ maneja_inventario: false }).isValid, true);
});

test('validateStep4 aprueba siempre los datos recibidos', () => {
  assert.deepEqual(validateStep4(), { isValid: true, errors: {}, message: null });
  assert.equal(validateStep4({ cualquier: 'cosa' }).isValid, true);
});

test('validateStep5 limita el título SEO a 250 caracteres', () => {
  assert.equal(validateStep5({ titulo_seo: repetir('a', 250) }).isValid, true);
  assert.equal(validateStep5({}).isValid, true);
  assert.equal(
    validateStep5({ titulo_seo: repetir('a', 251) }).errors.titulo_seo,
    'El título SEO no puede exceder 250 caracteres.',
  );
});

test('validateStep despacha cada paso y aprueba los pasos desconocidos', () => {
  assert.equal(validateStep(1, {}).isValid, false);
  assert.equal(validateStep(2, { costo_base: 0, precio_base: 10 }).isValid, true);
  assert.equal(validateStep(3, { maneja_inventario: false }).isValid, true);
  assert.equal(validateStep(4, {}).isValid, true);
  assert.equal(validateStep(5, {}).isValid, true);

  for (const paso of [0, 6, -1, undefined, null]) {
    assert.deepEqual(validateStep(paso, {}), { isValid: true, errors: {}, message: null });
  }
});

test('validateAllProductData aprueba un producto completo', () => {
  assert.deepEqual(validateAllProductData(productoValido()), {
    isValid: true,
    firstInvalidStep: null,
    errors: {},
    message: null,
  });
});

test('validateAllProductData detiene la validación en el primer paso inválido', () => {
  const sinNombre = validateAllProductData({ ...productoValido(), nombre: '' });
  assert.equal(sinNombre.isValid, false);
  assert.equal(sinNombre.firstInvalidStep, 1);
  assert.match(sinNombre.message, /^Paso 1: /);

  const sinPrecio = validateAllProductData({ ...productoValido(), precio_base: 0 });
  assert.equal(sinPrecio.firstInvalidStep, 2);
  assert.match(sinPrecio.message, /^Paso 2: /);

  const inventarioInvalido = validateAllProductData({ ...productoValido(), stock_minimo: 10, stock_maximo: 1 });
  assert.equal(inventarioInvalido.firstInvalidStep, 3);
  assert.match(inventarioInvalido.message, /^Paso 3: /);

  const seoInvalido = validateAllProductData({ ...productoValido(), titulo_seo: repetir('a', 251) });
  assert.equal(seoInvalido.firstInvalidStep, 5);
  assert.match(seoInvalido.message, /^Paso 5: /);
});

test('validateAllProductData ignora el paso 4 al no tener reglas propias', () => {
  const resultado = validateAllProductData({ ...productoValido(), paso4: 'sin datos' });

  assert.equal(resultado.isValid, true);
  assert.equal(resultado.firstInvalidStep, null);
});
