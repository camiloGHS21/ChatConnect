import { BadRequestException } from '@nestjs/common';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { sincronizarVariantes } from './producto-variante-update.helper.js';

const variante = (id: number, sku: string, componentes: number[], existencia = 0, reservado = 0) => ({
  id: String(id),
  sku,
  componentes: componentes.map(String),
  existencia: String(existencia),
  reservado: String(reservado),
});

function crearRunner(actuales: ReturnType<typeof variante>[]) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    if (sql.includes('AS componentes')) return actuales;
    if (sql.includes('INSERT INTO public.producto_variante (')) return [{ id_producto_variante: 99 }];
    return [];
  });
  const llamadas = (fragmento: string) => query.mock.calls.filter((c) => c[0].includes(fragmento)).map((c) => c[1]);
  return { runner: { query } as unknown as QueryRunner, query, llamadas };
}

const sincronizar = (runner: QueryRunner, variantes: any[]) => sincronizarVariantes(runner, 42, variantes, 5000);

describe('sincronizarVariantes', () => {
  it('bloquea el inventario antes de leer las variantes', async () => {
    const { runner, query } = crearRunner([]);

    await sincronizar(runner, []);

    expect(query.mock.calls[0][0]).toContain('FOR UPDATE');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('actualiza en su sitio la variante con el mismo SKU y reemplaza sus componentes', async () => {
    const { runner, llamadas } = crearRunner([variante(20, 'A-ROJ', [7], 5)]);

    await sincronizar(runner, [{ sku: ' A-ROJ ', precio: 900, codigo_barras: '770', componentes: [{ componenteId: 7 }] }]);

    expect(llamadas('SET sku = $2')).toEqual([[20, 'A-ROJ', '770', null, 900, 'activo']]);
    expect(llamadas('INSERT INTO public.variante_componente')).toEqual([[20, 7]]);
    expect(llamadas('INSERT INTO public.producto_variante (')).toHaveLength(0);
    expect(llamadas('DELETE FROM public.producto_variante')).toHaveLength(0);
    expect(llamadas('INSERT INTO public.inventario')).toHaveLength(0);
    expect(llamadas('UPDATE public.inventario')).toHaveLength(0);
  });

  it('conserva los componentes si la variante llega sin ellos', async () => {
    const { runner, llamadas } = crearRunner([variante(20, 'A', [7])]);

    await sincronizar(runner, [{ sku: 'A' }]);

    expect(llamadas('DELETE FROM public.variante_componente')).toHaveLength(0);
  });

  it('reconoce por sus componentes la variante cuyo SKU cambió', async () => {
    const { runner, llamadas } = crearRunner([variante(20, 'VIEJO-ROJ-40', [7, 8], 3)]);

    await sincronizar(runner, [{ sku: 'NUEVO-ROJ-40', componentes: [{ componenteId: 8 }, { id_atributo_componente: 7 }] }]);

    expect(llamadas('SET sku = $2')[0]?.slice(0, 2)).toEqual([20, 'NUEVO-ROJ-40']);
    expect(llamadas('INSERT INTO public.producto_variante (')).toHaveLength(0);
  });

  it('no empareja por el id que envía el formulario', async () => {
    const { runner, llamadas } = crearRunner([variante(1, 'A', [7], 4)]);

    await sincronizar(runner, [{ id: 1, sku: 'B', componentes: [{ componenteId: 9 }] }]);

    expect(llamadas("estado = 'inactivo'")).toEqual([[1]]);
    expect(llamadas('INSERT INTO public.producto_variante (')).toEqual([[42, 'B', null, null, 5000, 'activo']]);
    expect(llamadas('INSERT INTO public.variante_componente')).toEqual([[99, 9]]);
  });

  it('deja inactiva la variante retirada que tiene unidades y borra la que no', async () => {
    const { runner, llamadas } = crearRunner([variante(20, 'CON', [7], 2), variante(21, 'SIN', [8])]);

    await sincronizar(runner, []);

    expect(llamadas("estado = 'inactivo'")).toEqual([[20]]);
    expect(llamadas('DELETE FROM public.inventario')).toEqual([[21]]);
    expect(llamadas('DELETE FROM public.variante_componente')).toEqual([[21]]);
    expect(llamadas('DELETE FROM public.producto_variante')).toEqual([[21]]);
  });

  it('libera los códigos de barras de las conservadas y los reasignados antes de guardar', async () => {
    const { runner, query, llamadas } = crearRunner([variante(20, 'A', [7]), variante(21, 'B', [8])]);

    await sincronizar(runner, [{ sku: 'A', codigo_barras: '2' }, { sku: 'B', codigo_barras: '1' }]);

    expect(llamadas('SET codigo_barras = NULL')).toEqual([[42, [20, 21], ['2', '1']]]);
    const sentencias = query.mock.calls.map((c) => c[0]);
    expect(sentencias.findIndex((s) => s.includes('SET codigo_barras = NULL')))
      .toBeLessThan(sentencias.findIndex((s) => s.includes('SET sku = $2')));
  });

  it('rechaza cambiar el SKU de una variante con unidades reservadas, sin escribir nada', async () => {
    const { runner, query } = crearRunner([variante(20, 'A', [7], 5, 1)]);

    await expect(sincronizar(runner, [{ sku: 'Z', componentes: [{ componenteId: 7 }] }])).rejects.toThrow(BadRequestException);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('ignora las variantes sin SKU', async () => {
    const { runner, llamadas } = crearRunner([]);

    await sincronizar(runner, [{ sku: '   ' }, {}]);

    expect(llamadas('INSERT INTO public.producto_variante (')).toHaveLength(0);
  });
});
