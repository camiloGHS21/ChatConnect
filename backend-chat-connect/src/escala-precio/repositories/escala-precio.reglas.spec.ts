import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { MAX_ESCALAS, validarEscalas } from './escala-precio.reglas.js';

const e = (extra: object = {}) => ({ lista_precio_id: 1, cantidad_minima: 1, cantidad_maxima: 9, precio: 1000, ...extra });
const mensaje = (entrada: unknown) => {
  try { validarEscalas(entrada); } catch (error) { return (error as BadRequestException).message; }
  return null;
};

describe('validarEscalas (RF-06)', () => {
  it('acepta una escalera típica y normaliza tipos, moneda y redondeo', () => {
    const r = validarEscalas([
      e({ cantidad_minima: '1', cantidad_maxima: '9', precio: '1000.456', moneda: 'cop' }),
      e({ cantidad_minima: 10, cantidad_maxima: 49, precio: 900 }),
      e({ cantidad_minima: 50, cantidad_maxima: null, precio: 800 }),
    ]);
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ cantidad_minima: 1, cantidad_maxima: 9, precio: 1000.46, moneda: 'COP', activo: true });
    expect(r[2].cantidad_maxima).toBeNull();
  });

  it('una lista vacía es válida (borra las escalas) y debe ser un arreglo', () => {
    expect(validarEscalas([])).toEqual([]);
    expect(mensaje(undefined)).toMatch(/debe ser una lista/);
    expect(mensaje({})).toMatch(/debe ser una lista/);
  });

  it.each([
    ['sin lista', e({ lista_precio_id: undefined }), /Escala 1: elige una lista/],
    ['cantidad mínima 0', e({ cantidad_minima: 0 }), /mínima debe ser un entero/],
    ['cantidad mínima decimal', e({ cantidad_minima: 1.5 }), /mínima debe ser un entero/],
    ['máxima menor que la mínima', e({ cantidad_minima: 10, cantidad_maxima: 5 }), /máxima debe ser/],
    ['precio negativo', e({ precio: -1 }), /precio debe ser/],
    ['precio no numérico', e({ precio: 'abc' }), /precio debe ser/],
    ['precio desmesurado', e({ precio: 1e15 }), /precio debe ser/],
    ['moneda inválida', e({ moneda: 'PESOS' }), /moneda/],
    ['fecha inválida', e({ fecha_inicio: 'no-es-fecha' }), /fecha de inicio/],
    ['vigencia invertida', e({ fecha_inicio: '2026-12-31', fecha_fin: '2026-01-01' }), /termina antes de empezar/],
  ])('rechaza %s', (_caso, fila, esperado) => {
    expect(mensaje([fila])).toMatch(esperado);
  });

  it('indica qué fila falla', () => {
    expect(mensaje([e(), e({ cantidad_minima: 20, cantidad_maxima: 30 }), e({ precio: -5, cantidad_minima: 40, cantidad_maxima: 50 })])).toMatch(/^Escala 3:/);
  });

  it('limita el número de escalas por producto', () => {
    const muchas = Array.from({ length: MAX_ESCALAS + 1 }, (_, i) => e({ cantidad_minima: i + 1, cantidad_maxima: i + 1 }));
    expect(mensaje(muchas)).toMatch(/más de 50 escalas/);
  });

  describe('cruces entre escalas', () => {
    it('rechaza rangos que se solapan en la misma lista', () => {
      expect(mensaje([e({ cantidad_minima: 1, cantidad_maxima: 10 }), e({ cantidad_minima: 10, cantidad_maxima: 20 })])).toMatch(/Las escalas 1 y 2 se cruzan/);
    });

    it('un rango sin tope se cruza con cualquier otro que empiece después', () => {
      expect(mensaje([e({ cantidad_minima: 5, cantidad_maxima: null }), e({ cantidad_minima: 100, cantidad_maxima: 200 })])).toMatch(/se cruzan/);
    });

    it('rangos contiguos (1-9 y 10-19) no se cruzan', () => {
      expect(mensaje([e({ cantidad_minima: 1, cantidad_maxima: 9 }), e({ cantidad_minima: 10, cantidad_maxima: 19 })])).toBeNull();
    });

    it('listas distintas pueden cubrir las mismas cantidades', () => {
      expect(mensaje([e({ lista_precio_id: 1 }), e({ lista_precio_id: 2 })])).toBeNull();
    });

    it('las escalas inactivas no cuentan para los cruces', () => {
      expect(mensaje([e(), e({ activo: false })])).toBeNull();
    });

    it('mismas cantidades pero vigencias que no coinciden sí conviven (promoción temporal)', () => {
      expect(mensaje([
        e({ fecha_inicio: '2026-01-01', fecha_fin: '2026-06-30' }),
        e({ fecha_inicio: '2026-07-01', fecha_fin: '2026-12-31' }),
      ])).toBeNull();
      expect(mensaje([
        e({ fecha_inicio: '2026-01-01', fecha_fin: '2026-07-31' }),
        e({ fecha_inicio: '2026-07-01', fecha_fin: '2026-12-31' }),
      ])).toMatch(/se cruzan/);
    });
  });
});
