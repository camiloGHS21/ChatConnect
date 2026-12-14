import { beforeEach, describe, expect, it, vi } from 'vitest';
import { variantePorComponentes, opcionesDeExistencia } from './inventario-atributos.helper.js';

describe('variantePorComponentes', () => {
  const query = vi.fn();
  const em = { query } as any;
  let variantes: { id: number; componentes: number[] }[];
  let enUso: { id: number }[];
  const llamada = (fragmento: string) => query.mock.calls.find(([sql]) => sql.includes(fragmento));

  beforeEach(() => {
    vi.clearAllMocks();
    variantes = [];
    enUso = [{ id: 6 }];
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FOR UPDATE')) return [{ codigo_interno: '000001' }];
      if (sql.includes('FROM public.producto_atributo pa')) return enUso.map(({ id }) => ({
        id, genera_variante: true, componentes: [{ id: id * 10 + 2, nombre: 'M' }],
      }));
      if (sql.includes('SELECT pv.id_producto_variante AS id')) return variantes;
      if (sql.includes('INSERT INTO public.producto_variante')) return [{ id: 90 }];
      return [];
    });
  });

  it('crea la variante solo para la talla asignada al producto', async () => {
    await expect(variantePorComponentes(em, 2, 49, [62])).resolves.toBe(90);

    expect(llamada('INSERT INTO public.producto_variante')![1]).toEqual([49, '000001-M']);
    expect(llamada('INSERT INTO public.variante_componente')![1]).toEqual([90, 62]);
    expect(llamada('INSERT INTO public.producto_atributo')).toBeUndefined();
  });

  it('un producto sin atributos no hereda los de otro ni permite asociarlos desde inventario', async () => {
    enUso = [];
    expect(await opcionesDeExistencia(em, 2, 50)).toEqual({ asignados: false, atributos: [], variantes: [] });
    expect(query.mock.calls[0][1]).toEqual([2, 50]);
    await expect(variantePorComponentes(em, 2, 50, [62])).rejects.toThrow(/opción válida/);
    expect(llamada('INSERT INTO')).toBeUndefined();
  });

  it('sin asociación muestra las tallas de las variantes que el producto ya tiene guardadas', async () => {
    enUso = [];
    const tallas = [{ id: 9, nombre: 'talla', genera_variante: true, componentes: [{ id: 62, nombre: 'm' }] }];
    const base = query.getMockImplementation()!;
    query.mockImplementation(async (sql: string) => (sql.includes('c.id_atributo_componente IN') ? tallas : base(sql)));

    await expect(opcionesDeExistencia(em, 2, 49)).resolves.toMatchObject({ asignados: true, atributos: tallas });
    await expect(variantePorComponentes(em, 2, 49, [62])).resolves.toBe(90);
  });

  it('reutiliza la variante que ya combina esas opciones', async () => {
    variantes = [{ id: 11, componentes: [62] }];
    enUso = [{ id: 6 }];

    await expect(variantePorComponentes(em, 2, 49, [62])).resolves.toBe(11);
    expect(llamada('INSERT INTO public.producto_variante')).toBeUndefined();
  });

  it('exige una opción de cada atributo que ya usa el producto', async () => {
    enUso = [{ id: 6 }, { id: 7 }];

    await expect(variantePorComponentes(em, 2, 49, [62])).rejects.toThrow('cada atributo');
  });

  it('rechaza opciones que no son de la empresa', async () => {
    await expect(variantePorComponentes(em, 2, 49, [62, 999])).rejects.toThrow('una sola opción válida');
    await expect(variantePorComponentes(em, 2, 49, [])).rejects.toThrow('no son válidas');
  });
});
