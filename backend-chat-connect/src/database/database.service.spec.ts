import { describe, beforeEach, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { DatabaseService } from './database.service.js';

describe('DatabaseService', () => {
  let service: DatabaseService;
  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new DatabaseService(mockDataSource);
  });

  it('query delega en el DataSource y retorna los registros crudos', async () => {
    const filas = [{ id: 1 }, { id: 2 }];
    mockQuery.mockResolvedValueOnce(filas);

    const res = await service.query('SELECT * FROM public.tercero WHERE empresa_id = $1', [7]);

    expect(res).toBe(filas);
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(mockQuery).toHaveBeenCalledWith(
      'SELECT * FROM public.tercero WHERE empresa_id = $1',
      [7],
    );
  });

  it('query admite la ejecución sin parámetros', async () => {
    mockQuery.mockResolvedValueOnce([{ ok: 1 }]);

    await service.query('SELECT 1');

    expect(mockQuery).toHaveBeenCalledWith('SELECT 1', undefined);
  });

  it('getDataSource expone la misma instancia de DataSource inyectada', () => {
    expect(service.getDataSource()).toBe(mockDataSource);
  });
});
