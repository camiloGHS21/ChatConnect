import { beforeEach, describe, expect, it, vi } from 'vitest';
import { variantePorComponentes } from './inventario-atributos.helper.js';

describe('variantePorComponentes', () => {
  const query = vi.fn();
  const em = { query } as any;
  let variantes: { id: number; componentes: number[] }[];
  let enUso: { id: number }[];
  const llamada = (fragmento: string) => query.mock.calls.find(([sql]) => sql.includes(fragmento));

  beforeEach(() => {
    vi.clearAllMocks();
    variantes = [];
    enUso = [];
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FOR UPDATE')) return [{ codigo_interno: '000001' }];
      if (sql.includes('FROM public.atributo_componente c')) return [{ id: 62, nombre: 'M', atributo_id: 6 }];
      if (sql.includes('SELECT DISTINCT ac.atributo_id')) return enUso;
      if (sql.includes('INSERT INTO public.producto_atributo (')) return [{ id: 3 }];
      if (sql.includes('SELECT pv.id_producto_variante AS id')) return variantes;
      if (sql.includes('INSERT INTO public.producto_variante')) return [{ id: 90 }];
      return [];
    });
  });

  it('crea la variante de la talla elegida y asocia el atributo al producto', async () => {
    await expect(variantePorComponentes(em, 2, 49, [62])).resolves.toBe(90);

    expect(llamada('INSERT INTO public.producto_variante')![1]).toEqual([49, '000001-M']);
    expect(llamada('INSERT INTO public.variante_componente')![1]).toEqual([90, 62]);
    expect(llamada('INSERT INTO public.producto_atributo_componente')![1]).toEqual([3, 62]);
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
