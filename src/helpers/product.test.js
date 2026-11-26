import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDiscountAmount,
  getCalculatedPrice,
  getPreciseCurrency,
  resolveProductImageUrl,
} from './product.js';

test('getPreciseCurrency redondea a dos decimales y devuelve un número', () => {
  assert.equal(getPreciseCurrency(1234.5678), 1234.57);
  assert.equal(getPreciseCurrency(99.999), 100);
  assert.equal(getPreciseCurrency(0), 0);
  assert.equal(getPreciseCurrency(0.1 + 0.2), 0.3);
  assert.equal(typeof getPreciseCurrency(10), 'number');
});

test('getPreciseCurrency deja intactos los valores que ya tienen dos decimales', () => {
  for (const valor of [85000, 145000.5, 0.01, -12.34]) {
    assert.equal(getPreciseCurrency(valor), valor);
  }
});

test('getDiscountAmount interpreta los descuentos por valor fijo', () => {
  assert.equal(getDiscountAmount({ price: 100000, sale: { type: 'amount', discount: 15000 } }), 15000);
  assert.equal(getDiscountAmount({ price: 100000, sale: { type: 'amount', discount: 0 } }), 0);
  assert.equal(getDiscountAmount({ price: 100000, sale: { type: 'amount', discount: -500 } }), -500);
});

test('getDiscountAmount interpreta los descuentos porcentuales sobre el precio', () => {
  assert.equal(getDiscountAmount({ price: 100000, sale: { type: 'percent', discount: 20 } }), 20000);
  assert.equal(getDiscountAmount({ price: 100000, sale: { type: 'percent', discount: 0.5 } }), 500);
  assert.equal(getDiscountAmount({ price: 145000, sale: { type: 'percent', discount: 19 } }), 27550);
});

test('getDiscountAmount devuelve 0 cuando no hay promoción o el tipo es desconocido', () => {
  assert.equal(getDiscountAmount({ price: 100000 }), 0);
  assert.equal(getDiscountAmount({ price: 100000, sale: null }), 0);
  assert.equal(getDiscountAmount({ price: 100000, sale: { type: 'gift', discount: 5000 } }), 0);
  assert.equal(getDiscountAmount({}), 0);
});

test('getCalculatedPrice aplica el porcentaje y ajusta a dos decimales', () => {
  assert.equal(getCalculatedPrice({ price: 145000, sale: { type: 'percent', discount: 19 } }), 117450);
  assert.equal(getCalculatedPrice({ price: 100000, sale: { type: 'percent', discount: 33.3333 } }), 66666.7);
});

test('getCalculatedPrice resta los descuentos por valor fijo', () => {
  assert.equal(getCalculatedPrice({ price: 145000, sale: { type: 'amount', discount: 15000 } }), 130000);
  assert.equal(getCalculatedPrice({ price: 1000, sale: { type: 'amount', discount: 333.3333 } }), 666.67);
});

test('getCalculatedPrice conserva el precio cuando no hay promoción', () => {
  assert.equal(getCalculatedPrice({ price: 145000 }), 145000);
  assert.equal(getCalculatedPrice({ price: 145000, sale: { type: 'gift', discount: 9000 } }), 145000);
  assert.equal(getCalculatedPrice({ price: 0.005 }), 0.01);
});

test('getCalculatedPrice nunca supera los dos decimales', () => {
  for (const precio of [145000, 99999.999, 333.335, 1.005]) {
    const calculado = getCalculatedPrice({ price: precio, sale: { type: 'percent', discount: 7.5 } });
    assert.equal(Number(calculado.toFixed(2)), calculado, String(precio));
  }
});

test('resolveProductImageUrl acepta cadenas y elimina espacios sobrantes', () => {
  assert.equal(resolveProductImageUrl('https://cdn.tienda.com/uno.png'), 'https://cdn.tienda.com/uno.png');
  assert.equal(resolveProductImageUrl('  https://cdn.tienda.com/uno.png  '), 'https://cdn.tienda.com/uno.png');
  assert.equal(resolveProductImageUrl('/imagenes/relativa.png'), '/imagenes/relativa.png');
});

test('resolveProductImageUrl resuelve objetos con url, src o imagen_principal', () => {
  assert.equal(resolveProductImageUrl({ url: 'https://cdn.tienda.com/url.png' }), 'https://cdn.tienda.com/url.png');
  assert.equal(resolveProductImageUrl({ src: 'https://cdn.tienda.com/src.png' }), 'https://cdn.tienda.com/src.png');
  assert.equal(resolveProductImageUrl({ imagen_principal: 'https://cdn.tienda.com/principal.png' }), 'https://cdn.tienda.com/principal.png');
});

test('resolveProductImageUrl respeta la prioridad url, src, imagen_principal', () => {
  const objeto = {
    url: 'https://cdn.tienda.com/url.png',
    src: 'https://cdn.tienda.com/src.png',
    imagen_principal: 'https://cdn.tienda.com/principal.png',
  };

  assert.equal(resolveProductImageUrl(objeto), objeto.url);
  assert.equal(resolveProductImageUrl({ src: objeto.src, imagen_principal: objeto.imagen_principal }), objeto.src);
});

test('resolveProductImageUrl devuelve null para valores ausentes o vacíos', () => {
  for (const entrada of [null, undefined, '', '   ', [], {}, { url: '' }, { src: '', imagen_principal: '' }, { otro: 'x' }]) {
    assert.equal(resolveProductImageUrl(entrada), null, JSON.stringify(entrada));
  }
});

test('resolveProductImageUrl devuelve null para valores no textuales', () => {
  for (const entrada of [123, 12.5, true, false, () => 'https://cdn.tienda.com/fn.png']) {
    assert.equal(resolveProductImageUrl(entrada), null, String(entrada));
  }
});
