import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import type { ConsecutivoModel } from '../models/consecutivo.model.js';
import { ConsecutivoRepository } from './consecutivo.repository.js';

// SQL is inspected as orchestration only; it is never sent to PostgreSQL.
describe('ConsecutivoRepository — bootstrap transaction orchestration', () => {
  const find = vi.fn();
  const save = vi.fn();
  const query = vi.fn();
  const transaction = vi.fn();
  const managerQuery = vi.fn();
  let repository: ConsecutivoRepository;

  const rows = (company = 8, current = 0) =>
    [
      ['producto', 'PRD-'],
      ['pedido', 'PED-'],
      ['remision', 'REM-'],
      ['cotizacion', 'COT-'],
    ].map(([modulo, prefijo], index) => ({
      id: index + 1,
      empresaId: company,
      modulo,
      prefijo,
      consecutivoActual: current,
      longitud: 6,
      estado: 'activo',
    }));

  beforeEach(() => {
    vi.resetAllMocks();
    repository = new ConsecutivoRepository(
      { find, save } as unknown as Repository<ConsecutivoModel>,
      { query, transaction } as unknown as DataSource,
    );
    query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id_empresa: '8' }]);
    find.mockResolvedValue(rows());
    transaction.mockImplementation(async (callback) =>
      callback({ query: managerQuery }),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('installs the generator and locks a company sequence before reading orders', async () => {
    managerQuery
      .mockResolvedValueOnce([{ consecutivo_actual: '0' }])
      .mockResolvedValueOnce([]);
    await repository.onApplicationBootstrap();
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(
        'CREATE OR REPLACE FUNCTION public.generar_consecutivo_documento',
      ),
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      'SELECT id_empresa FROM public.empresa',
    );
    expect(find).toHaveBeenCalledWith({
      where: { empresaId: 8 },
      order: { id: 'ASC' },
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(managerQuery).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('FOR UPDATE'),
      [2, 8],
    );
    expect(managerQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('ORDER BY created_at ASC, id_pedido ASC'),
      [8],
    );
    expect(managerQuery).toHaveBeenCalledTimes(2);
  });

  it('renumbers initial orders in query order using company-scoped updates', async () => {
    managerQuery
      .mockResolvedValueOnce([{ consecutivo_actual: 0 }])
      .mockResolvedValueOnce([{ id_pedido: 31 }, { id_pedido: 32 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ numero: 'PED-000001' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ numero: 'PED-000002' }])
      .mockResolvedValueOnce([]);
    await repository.onApplicationBootstrap();
    expect(managerQuery).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('__MIG-'),
      [8],
    );
    expect(managerQuery).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('generar_consecutivo_documento'),
      [8],
    );
    expect(managerQuery).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining('AND empresa_id = $3'),
      ['PED-000001', 31, 8],
    );
    expect(managerQuery).toHaveBeenNthCalledWith(
      7,
      expect.stringContaining('AND empresa_id = $3'),
      ['PED-000002', 32, 8],
    );
    expect(managerQuery).toHaveBeenCalledTimes(7);
  });

  it('does not start migration when the current sequence is already advanced', async () => {
    find.mockResolvedValue(rows(8, 12));
    await repository.onApplicationBootstrap();
    expect(transaction).not.toHaveBeenCalled();
    expect(managerQuery).not.toHaveBeenCalled();
  });

  it.each([{ locked: [] }, { locked: [{ consecutivo_actual: 1 }] }])(
    'rechecks the locked row and skips migration after a concurrent change $locked',
    async ({ locked }) => {
      const error = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});
      managerQuery.mockResolvedValueOnce(locked);
      await repository.onApplicationBootstrap();
      expect(managerQuery).toHaveBeenCalledTimes(1);
      expect(error).not.toHaveBeenCalled();
    },
  );

  it('initializes every company independently', async () => {
    query
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id_empresa: '8' }, { id_empresa: '9' }]);
    find.mockResolvedValueOnce(rows(8, 1)).mockResolvedValueOnce(rows(9, 2));
    await repository.onApplicationBootstrap();
    expect(find).toHaveBeenNthCalledWith(1, {
      where: { empresaId: 8 },
      order: { id: 'ASC' },
    });
    expect(find).toHaveBeenNthCalledWith(2, {
      where: { empresaId: 9 },
      order: { id: 'ASC' },
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('logs generator installation errors without an unhandled bootstrap rejection', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    query.mockReset().mockRejectedValue(new Error('DDL failed'));
    await expect(repository.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('DDL failed'));
    expect(find).not.toHaveBeenCalled();
  });

  it('awaits and logs transaction failures instead of leaking an open promise', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    transaction.mockRejectedValue(new Error('migration failed'));
    await expect(repository.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('migration failed'),
    );
  });
});
