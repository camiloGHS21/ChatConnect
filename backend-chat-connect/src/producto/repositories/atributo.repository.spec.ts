import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { AtributoRepository } from './atributo.repository.js';

describe('AtributoRepository', () => {
  const query = vi.fn();
  let repo: AtributoRepository;
  let ocupados: { nombre: string; unidades: number }[];
  const llamadas = (fragmento: string) => query.mock.calls.filter(([sql]) => String(sql).includes(fragmento));

  beforeEach(() => {
    ocupados = [];
    query.mockReset().mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT nombre FROM public.atributo WHERE id_atributo')) return [{ nombre: 'talla' }];
      if (sql.includes('SELECT id_atributo_componente AS id')) return [{ id: '42' }, { id: '43' }];
      if (sql.includes('SELECT atributo_id, nombre')) return [{ atributo_id: 9, nombre: 'x' }];
      if (sql.includes('SUM(GREATEST')) return ocupados;
      return [];
    });
    repo = new AtributoRepository({
      transaction: (fn: (em: unknown) => unknown) => fn({ query }),
    } as unknown as DataSource);
  });

  it('cambia el nombre del atributo de la empresa', async () => {
    await expect(repo.editarAtributo(9, { nombre: ' Talla ' }, 2)).resolves.toEqual({ id: 9, nombre: 'Talla' });
    expect(llamadas('UPDATE public.atributo SET nombre')[0][1]).toEqual([9, 2, 'Talla']);
  });

  it('elimina el atributo, sus asociaciones y las variantes sin unidades', async () => {
    await expect(repo.eliminarAtributo(9, 2)).resolves.toEqual({ id: 9 });
    expect(llamadas('UPDATE public.producto_variante SET')[0][1]).toEqual([[42, 43]]);
    expect(llamadas('DELETE FROM public.producto_atributo WHERE')).toHaveLength(1);
    expect(llamadas("UPDATE public.atributo SET estado = 'inactivo'")).toHaveLength(1);
  });

  it('no elimina atributos ni opciones que todavía tienen unidades y dice en qué producto', async () => {
    ocupados = [{ nombre: 'Buzo', unidades: 110 }];
    await expect(repo.eliminarAtributo(9, 2)).rejects.toThrow(/Buzo \(110 uds\)/);
    await expect(repo.eliminarComponente(42, 2)).rejects.toThrow(/la opción «x»/);
    expect(llamadas('DELETE FROM')).toHaveLength(0);
    expect(llamadas('UPDATE public.')).toHaveLength(0);
  });

  it('exige que el atributo exista en la empresa', async () => {
    query.mockResolvedValue([]);
    await expect(repo.eliminarAtributo(9, 5)).rejects.toThrow(/no existe/);
    await expect(repo.editarComponente(42, { nombre: 'm' }, 5)).rejects.toThrow(/no existe/);
  });
});
