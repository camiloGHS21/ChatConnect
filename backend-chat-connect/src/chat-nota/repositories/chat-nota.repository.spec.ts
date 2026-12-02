import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatNotaRepository } from './chat-nota.repository.js';

describe('ChatNotaRepository (RF-22)', () => {
  const query = vi.fn();
  let repo: ChatNotaRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new ChatNotaRepository({ query } as never);
  });

  const conversacionYAutor = () =>
    query
      .mockResolvedValueOnce([{ id_conversacion: 5, tercero_id: 9 }])
      .mockResolvedValueOnce([{ nombre: 'Ana', apellido: 'Pérez' }])
      .mockResolvedValueOnce([{ id_mensaje: 77, created_at: '2026-12-01T15:00:00Z' }]);

  it('guarda la nota como outbound/nota_interna en la empresa del token, sin llamar a Meta', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    conversacionYAutor();
    const nota = await repo.crear(7, 5, '  Cliente pide factura electrónica  ', 3);

    expect(nota).toMatchObject({ id: 77, emisor: 'nota', tipo: 'nota_interna', texto: 'Cliente pide factura electrónica', autor: 'Ana Pérez' });
    const [sql, params] = query.mock.calls[2];
    expect(sql).toMatch(/'outbound'/);
    expect(params[0]).toBe(7);
    expect(params[1]).toBe(5);
    expect(params[2]).toBe(9);
    expect(params[3]).toMatch(/^nota-[0-9a-f-]{36}$/);
    expect(params[4]).toBe('nota_interna');
    expect(JSON.parse(params[6])).toEqual({ interna: true, autor: { id: 3, nombre: 'Ana Pérez' } });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('valida que la conversación pertenezca a la empresa (aislamiento multitenant)', async () => {
    query.mockResolvedValueOnce([]);
    await expect(repo.crear(7, 999, 'hola', 3)).rejects.toThrow(NotFoundException);
    expect(query.mock.calls[0][1]).toEqual([999, 7]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it.each([[''], ['   '], [undefined], [123], ['x'.repeat(1001)]])('rechaza una nota inválida (%s)', async (texto) => {
    await expect(repo.crear(7, 5, texto, 3)).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('usa "Asesor" cuando no hay usuario identificado', async () => {
    query.mockResolvedValueOnce([{ id_conversacion: 5, tercero_id: null }]).mockResolvedValueOnce([{ id_mensaje: 1, created_at: new Date() }]);
    await expect(repo.crear(7, 5, 'nota')).resolves.toMatchObject({ autor: 'Asesor' });
  });
});
