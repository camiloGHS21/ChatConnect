import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import type { ConsecutivoModel } from '../models/consecutivo.model.js';
import { ConsecutivoRepository } from './consecutivo.repository.js';

// All storage operations are doubles: these tests do not execute SQL or prove
// PostgreSQL uniqueness, locking, trigger behavior or concurrent allocation.
describe('ConsecutivoRepository — validation, mapping and company isolation', () => {
  const find = vi.fn();
  const findOne = vi.fn();
  const save = vi.fn();
  let repository: ConsecutivoRepository;
  const row = (overrides: Partial<ConsecutivoModel> = {}) =>
    ({
      id: 4,
      empresaId: 8,
      modulo: 'productos',
      prefijo: 'PRD-',
      consecutivoActual: 20,
      longitud: 6,
      estado: 'activo',
      ...overrides,
    }) as ConsecutivoModel;

  beforeEach(() => {
    vi.resetAllMocks();
    repository = new ConsecutivoRepository(
      { find, findOne, save } as unknown as Repository<ConsecutivoModel>,
      {} as DataSource,
    );
    save.mockImplementation(async (value) => ({ id: 40, ...value }));
    findOne.mockResolvedValue(row());
  });

  it.each([0, -1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid company ID %s before listing storage',
    async (company) => {
      await expect(repository.listar(company)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(find).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
    },
  );

  it.each([0, -1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid sequence ID %s before lookup',
    async (id) => {
      await expect(repository.actualizar(id, 8, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(findOne).not.toHaveBeenCalled();
    },
  );

  it('rejects an invalid company on updates before lookup', async () => {
    await expect(repository.actualizar(4, 0, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findOne).not.toHaveBeenCalled();
  });

  it('does not update a sequence belonging to a different company', async () => {
    findOne.mockResolvedValue(null);
    await expect(repository.actualizar(4, 9, {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(findOne).toHaveBeenCalledExactlyOnceWith({
      where: { id: 4, empresaId: 9 },
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('creates missing modules scoped to the requested company and maps previews', async () => {
    find.mockResolvedValue([]);
    const result = await repository.listar(8);
    expect(find).toHaveBeenCalledExactlyOnceWith({
      where: { empresaId: 8 },
      order: { id: 'ASC' },
    });
    expect(save).toHaveBeenCalledTimes(4);
    expect(save).toHaveBeenNthCalledWith(1, {
      empresaId: 8,
      modulo: 'producto',
      prefijo: 'PRD-',
      consecutivoActual: 0,
      longitud: 6,
      estado: 'activo',
    });
    expect(
      result.map((item) => [item.modulo, item.nombre, item.siguiente]),
    ).toEqual([
      ['producto', 'Productos', 'PRD-000001'],
      ['pedido', 'Pedidos', 'PED-000001'],
      ['remision', 'Remisiones', 'REM-000001'],
      ['cotizacion', 'Cotizaciones', 'COT-000001'],
    ]);
    expect(save.mock.calls.every(([value]) => value.empresaId === 8)).toBe(
      true,
    );
  });

  it('normalizes plural module names and avoids duplicate creation', async () => {
    find.mockResolvedValue([
      row(),
      row({ id: 5, modulo: ' PEDIDOS ', prefijo: 'PED-' }),
      row({ id: 6, modulo: 'remisiones', prefijo: null }),
      row({ id: 7, modulo: 'cotizaciones', prefijo: 'COT-' }),
    ]);
    const result = await repository.listar(8);
    expect(save).not.toHaveBeenCalled();
    expect(result.map((item) => item.modulo)).toEqual([
      'producto',
      'pedido',
      'remision',
      'cotizacion',
    ]);
    expect(result[0]).toMatchObject({
      id: 4,
      consecutivo_actual: 20,
      longitud: 6,
      siguiente: 'PRD-000021',
    });
    expect(result[2]).toMatchObject({ prefijo: '', siguiente: '000021' });
  });

  it('normalizes prefix, reactivates the record and maps a new preview', async () => {
    findOne.mockResolvedValue(row({ estado: 'inactivo' }));
    const result = await repository.actualizar(4, 8, {
      prefijo: ' p- ',
      consecutivo_actual: 9,
      longitud: 3,
    });
    expect(save).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: 4,
        empresaId: 8,
        prefijo: 'P-',
        consecutivoActual: 9,
        longitud: 3,
        estado: 'activo',
      }),
    );
    expect(result).toEqual({
      id: 4,
      modulo: 'producto',
      nombre: 'Productos',
      prefijo: 'P-',
      consecutivo_actual: 9,
      longitud: 3,
      estado: 'activo',
      siguiente: 'P-010',
    });
  });

  it.each([null, '', '   '])(
    'clears a prefix %j without substituting the default',
    async (prefijo) => {
      const result = await repository.actualizar(4, 8, { prefijo });
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ prefijo: null }),
      );
      expect(result.prefijo).toBe('');
      expect(result.siguiente).toBe('000021');
    },
  );

  it('preserves fields absent from a partial update', async () => {
    const result = await repository.actualizar(4, 8, {});
    expect(result).toMatchObject({
      prefijo: 'PRD-',
      consecutivo_actual: 20,
      longitud: 6,
    });
  });

  it.each([
    { prefijo: 'x'.repeat(51) },
    { consecutivo_actual: -1 },
    { consecutivo_actual: 1.2 },
    { consecutivo_actual: NaN },
    { consecutivo_actual: Infinity },
    { consecutivo_actual: Number.MAX_SAFE_INTEGER + 1 },
    { longitud: 0 },
    { longitud: 21 },
    { longitud: 1.2 },
    { longitud: NaN },
  ])('rejects invalid update %j without saving', async (dto) => {
    await expect(repository.actualizar(4, 8, dto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(save).not.toHaveBeenCalled();
  });

  it.each([1, 20])(
    'accepts the length boundary %s and zero current value',
    async (longitud) => {
      const result = await repository.actualizar(4, 8, {
        longitud,
        consecutivo_actual: 0,
        prefijo: 'X'.repeat(50),
      });
      expect(result.siguiente).toBe(
        'X'.repeat(50) + '1'.padStart(longitud, '0'),
      );
    },
  );

  it('does not truncate a preview when its number exceeds configured length', async () => {
    const result = await repository.actualizar(4, 8, {
      consecutivo_actual: 999,
      longitud: 2,
    });
    expect(result.siguiente).toBe('PRD-1000');
  });

  it('uses the stored name for an unknown module', async () => {
    findOne.mockResolvedValue(row({ modulo: 'factura' }));
    const result = await repository.actualizar(4, 8, {});
    expect(result).toMatchObject({ modulo: 'factura', nombre: 'factura' });
  });

  it('propagates save failures instead of returning a successful preview', async () => {
    save.mockRejectedValue(new Error('write failed'));
    await expect(repository.actualizar(4, 8, {})).rejects.toThrow(
      'write failed',
    );
  });
});
