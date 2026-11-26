import { describe, expect, it, vi } from 'vitest';
import type { ConsecutivoRepository } from '../repositories/consecutivo.repository.js';
import { ConsecutivoController } from './consecutivo.controller.js';

describe('ConsecutivoController', () => {
  const setup = () => {
    const repo = { listar: vi.fn(), actualizar: vi.fn() };
    return {
      repo,
      controller: new ConsecutivoController(
        repo as unknown as ConsecutivoRepository,
      ),
    };
  };

  it.each([
    [undefined, 1],
    ['8', 8],
  ] as const)('lists company %s', async (query, company) => {
    const { repo, controller } = setup();
    repo.listar.mockResolvedValue([{ id: 4 }]);
    await expect(controller.listar(query)).resolves.toEqual([{ id: 4 }]);
    expect(repo.listar).toHaveBeenCalledExactlyOnceWith(company);
  });

  it.each([
    [undefined, 1],
    ['8', 8],
  ] as const)(
    'updates numeric IDs and passes the DTO unchanged for company %s',
    async (query, company) => {
      const { repo, controller } = setup();
      const dto = { prefijo: 'P-', longitud: 5, consecutivo_actual: 9 };
      repo.actualizar.mockResolvedValue({ siguiente: 'P-00010' });
      await expect(controller.actualizar('4', dto, query)).resolves.toEqual({
        siguiente: 'P-00010',
      });
      expect(repo.actualizar).toHaveBeenCalledExactlyOnceWith(4, company, dto);
    },
  );

  it('propagates repository failures without reporting success', async () => {
    const { repo, controller } = setup();
    repo.actualizar.mockRejectedValue(new Error('failure'));
    await expect(controller.actualizar('4', {})).rejects.toThrow('failure');
  });
});
