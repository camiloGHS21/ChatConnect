import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { RetencionModel } from '../models/retencion.model.js';
import { RetencionRepository } from './retencion.repository.js';

function crearEscenario() {
  const consulta = vi.fn().mockResolvedValue([]);
  const consultaTx = vi.fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
    .mockResolvedValue([]);
  const resultadosTx: string[] = [];
  const transaction = vi.fn(async (trabajo: (manager: EntityManager) => Promise<unknown>) => {
    try {
      const resultado = await trabajo({ query: consultaTx } as unknown as EntityManager);
      resultadosTx.push('commit');
      return resultado;
    } catch (error) {
      resultadosTx.push('rollback');
      throw error;
    }
  });
  const dataSource = { transaction } as unknown as DataSource;
  const orm = { query: consulta } as unknown as Repository<RetencionModel>;
  const repo = new RetencionRepository(orm, dataSource);
  const sentencias = (fragmento: string) => consultaTx.mock.calls.filter(([sql]) => sql.includes(fragmento));
  return { repo, orm, dataSource, consulta, consultaTx, transaction, resultadosTx, sentencias };
}

const fila = {
  id: '12', empresa_id: '4', nombre: 'Retención de prueba', estado: 'activo',
  codigo: 'PRUEBA', grupo: 'RENTA', tipo: 'PORCENTAJE', porcentaje: '2.5000',
  base_calculo: 'PAGO', base_minima_uvt: '10.0000', condicion: 'Condición de prueba',
  norma: 'Norma de prueba', fuente_url: null, seleccionable: true,
  verificado_en: '2026-11-10', total_productos: '3',
};

describe('RetencionRepository: esquema y semilla SQL reales', () => {
  it('carga assets relativos al módulo, crea esquema una vez y siembra en cada carga/empresa', async () => {
    const e = crearEscenario();
    await e.repo.asegurarPorDefecto(4);
    await e.repo.asegurarPorDefecto(4);
    await e.repo.asegurarPorDefecto(9);

    expect(e.sentencias('ALTER TABLE public.retencion')).toHaveLength(1);
    const semillas = e.sentencias('INSERT INTO public.retencion');
    expect(semillas).toHaveLength(3);
    expect(semillas.map(([, params]) => params)).toEqual([[4], [4], [9]]);
    expect(semillas[0][0]).toContain('ON CONFLICT DO NOTHING');
    expect(semillas[0][0]).toContain('RF_COMBUSTIBLES_PETROLEO');
    expect(e.transaction).toHaveBeenCalledTimes(4);
    expect(e.resultadosTx).toEqual(['commit', 'commit', 'commit', 'commit']);
    expect(e.consulta).not.toHaveBeenCalled();
  });

  it('comparte la promesa de esquema entre instancias y cargas concurrentes', async () => {
    const e = crearEscenario();
    const otra = new RetencionRepository(e.orm, e.dataSource);
    await Promise.all([
      e.repo.asegurarPorDefecto(4), otra.asegurarPorDefecto(4),
      e.repo.asegurarPorDefecto(9), otra.asegurarPorDefecto(9),
    ]);
    expect(e.sentencias('ALTER TABLE public.retencion')).toHaveLength(1);
    expect(e.sentencias('INSERT INTO public.retencion')).toHaveLength(4);
    const locks = e.sentencias('pg_advisory_xact_lock');
    expect(locks).toHaveLength(5);
    expect(locks[0][1]).toEqual(['retenciones:esquema:public.retencion']);
    expect(locks.filter(([, p]) => p?.[0] === 'retenciones:dian:empresa:4')).toHaveLength(2);
    expect(locks.filter(([, p]) => p?.[0] === 'retenciones:dian:empresa:9')).toHaveLength(2);
  });

  it('no comparte el esquema entre DataSources distintos', async () => {
    const a = crearEscenario();
    const b = crearEscenario();
    await Promise.all([a.repo.asegurarPorDefecto(4), b.repo.asegurarPorDefecto(4)]);
    expect(a.sentencias('ALTER TABLE public.retencion')).toHaveLength(1);
    expect(b.sentencias('ALTER TABLE public.retencion')).toHaveLength(1);
  });

  it('bloquea antes de ejecutar DDL y antes de INSERT, dentro de sus transacciones', async () => {
    const e = crearEscenario();
    await e.repo.asegurarPorDefecto(4);
    const llamadas = e.consultaTx.mock.calls;
    expect(llamadas[0][0]).toContain('pg_advisory_xact_lock');
    expect(llamadas[1][0]).toContain('ALTER TABLE public.retencion');
    expect(llamadas[2]).toEqual([
      'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))',
      ['retenciones:dian:empresa:4'],
    ]);
    expect(llamadas[3][0]).toContain('INSERT INTO public.retencion');
  });

  it('propaga el error de esquema, no siembra y permite reintento', async () => {
    const e = crearEscenario();
    const error = new Error('DDL rechazado');
    let fallo = true;
    e.consultaTx.mockImplementation(async sql => {
      if (sql.includes('ALTER TABLE') && fallo) { fallo = false; throw error; }
      return [];
    });
    await expect(e.repo.asegurarPorDefecto(4)).rejects.toBe(error);
    expect(e.sentencias('INSERT INTO public.retencion')).toHaveLength(0);
    await e.repo.asegurarPorDefecto(4);
    expect(e.sentencias('ALTER TABLE public.retencion')).toHaveLength(2);
    expect(e.sentencias('INSERT INTO public.retencion')).toHaveLength(1);
    expect(e.resultadosTx).toEqual(['rollback', 'commit', 'commit']);
  });

  it('propaga fallo de commit del esquema y tampoco cachea ese intento', async () => {
    const e = crearEscenario();
    const error = new Error('commit rechazado');
    e.transaction.mockRejectedValueOnce(error);
    await expect(e.repo.asegurarPorDefecto(4)).rejects.toBe(error);
    await e.repo.asegurarPorDefecto(4);
    expect(e.transaction).toHaveBeenCalledTimes(3);
    expect(e.sentencias('INSERT INTO public.retencion')).toHaveLength(1);
  });

  it('propaga errores de semilla; reintenta INSERT sin volver a migrar', async () => {
    const e = crearEscenario();
    const error = new Error('INSERT rechazado');
    let fallo = true;
    e.consultaTx.mockImplementation(async sql => {
      if (sql.includes('INSERT INTO') && fallo) { fallo = false; throw error; }
      return [];
    });
    await expect(e.repo.asegurarPorDefecto(4)).rejects.toBe(error);
    await e.repo.asegurarPorDefecto(4);
    expect(e.sentencias('ALTER TABLE public.retencion')).toHaveLength(1);
    expect(e.sentencias('INSERT INTO public.retencion')).toHaveLength(2);
    expect(e.resultadosTx).toEqual(['commit', 'rollback', 'commit']);
  });
});

describe('RetencionRepository.listar', () => {
  it('retorna snake_case y convierte bigint/numeric/count sin perder ceros ni NULL legacy', async () => {
    const e = crearEscenario();
    e.consulta.mockResolvedValue([
      fila,
      { ...fila, id: '13', porcentaje: null, base_minima_uvt: null, codigo: null, total_productos: '0' },
      { ...fila, id: '14', porcentaje: '0.0000', base_minima_uvt: '0.0000' },
    ]);
    const resultado = await e.repo.listar(4);
    expect(resultado[0]).toEqual({
      ...fila, id: 12, empresa_id: 4, porcentaje: 2.5, base_minima_uvt: 10, total_productos: 3,
    });
    expect(resultado[1]).toMatchObject({ id: 13, porcentaje: null, base_minima_uvt: null, codigo: null, total_productos: 0 });
    expect(resultado[2]).toMatchObject({ porcentaje: 0, base_minima_uvt: 0 });
    expect(resultado[0]).not.toHaveProperty('baseCalculo');
    expect(e.sentencias('INSERT INTO public.retencion')).toHaveLength(0);
  });

  it('cuenta productos DISTINCT y evita contar productos de otra empresa', async () => {
    const e = crearEscenario();
    await e.repo.listar(4);
    const [sql, params] = e.consulta.mock.calls[0];
    expect(params).toEqual([4]);
    expect(sql).toContain('COUNT(DISTINCT p.id_producto)');
    expect(sql).toContain('p.empresa_id = r.empresa_id');
    expect(sql).toContain('WHERE r.empresa_id = $1');
    expect(sql).toContain('LEFT JOIN public.producto_retencion');
    expect(sql).toContain('r.verificado_en::text AS verificado_en');
    expect(sql).not.toContain("r.estado = 'activo'");
    expect(sql).not.toContain('r.porcentaje IS NOT NULL');
  });

  it('soloActivas exige activo, seleccionable y tarifa no NULL conjuntamente', async () => {
    const e = crearEscenario();
    await e.repo.listar(4, true);
    expect(e.consulta.mock.calls[0][0]).toContain(
      "AND r.estado = 'activo' AND r.seleccionable = TRUE AND r.porcentaje IS NOT NULL",
    );
  });

  it('propaga fallos de lectura', async () => {
    const e = crearEscenario();
    const error = new Error('sin conexión');
    e.consulta.mockRejectedValue(error);
    await expect(e.repo.listar(4)).rejects.toBe(error);
  });
});

describe('RetencionRepository.actualizarEstado', () => {
  it.each(['activo', 'inactivo'])('actualiza %s exclusivamente por id y empresa, sin tocar ediciones', async estado => {
    const e = crearEscenario();
    e.consulta.mockResolvedValue([{ id: '12', estado }]);
    await expect(e.repo.actualizarEstado(12, estado, 4)).resolves.toEqual({ id: 12, estado });
    const [sql, params] = e.consulta.mock.calls[0];
    expect(params).toEqual([12, estado, 4]);
    expect(sql).toContain('SET estado = $2');
    expect(sql).toContain('WHERE id_retencion = $1 AND empresa_id = $3');
    expect(sql).toContain('SELECT id_retencion AS id, estado FROM modificada');
    expect(sql).not.toMatch(/DELETE|SET porcentaje|SET nombre/);
    expect(e.sentencias('INSERT INTO public.retencion')).toHaveLength(0);
  });

  it.each(['ACTIVO', '', 'eliminado', 'activo; DROP TABLE public.retencion'])('rechaza estado inválido %s sin consultar BD', async estado => {
    const e = crearEscenario();
    await expect(e.repo.actualizarEstado(12, estado, 4)).rejects.toBeInstanceOf(BadRequestException);
    expect(e.consulta).not.toHaveBeenCalled();
    expect(e.transaction).not.toHaveBeenCalled();
  });

  it('responde no encontrado si el registro no pertenece a la empresa o no existe', async () => {
    const e = crearEscenario();
    e.consulta.mockResolvedValue([]);
    await expect(e.repo.actualizarEstado(12, 'inactivo', 9)).rejects.toBeInstanceOf(NotFoundException);
    expect(e.consulta.mock.calls[0][1]).toEqual([12, 'inactivo', 9]);
  });

  it('propaga fallos de escritura', async () => {
    const e = crearEscenario();
    const error = new Error('escritura rechazada');
    e.consulta.mockRejectedValue(error);
    await expect(e.repo.actualizarEstado(12, 'inactivo', 4)).rejects.toBe(error);
  });

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rechaza ids no seguros: %s', async id => {
    const e = crearEscenario();
    await expect(e.repo.asegurarPorDefecto(id)).rejects.toBeInstanceOf(BadRequestException);
    await expect(e.repo.listar(id)).rejects.toBeInstanceOf(BadRequestException);
    await expect(e.repo.actualizarEstado(id, 'activo', 4)).rejects.toBeInstanceOf(BadRequestException);
    await expect(e.repo.actualizarEstado(12, 'activo', id)).rejects.toBeInstanceOf(BadRequestException);
    expect(e.transaction).not.toHaveBeenCalled();
    expect(e.consulta).not.toHaveBeenCalled();
  });
});
