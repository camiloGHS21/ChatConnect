import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { InventarioController } from '../src/inventario/controllers/inventario.controller.js';
import { InventarioRepository } from '../src/inventario/repositories/inventario.repository.js';
import { createHttpApp, mockMethods } from './test-utils/http-app.js';

describe('Inventario HTTP — request conversion, pipes and error serialization', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () => mockMethods('listar', 'obtenerKpis', 'ajustarStock');
  beforeEach(async () => {
    repo = makeRepo();
    app = await createHttpApp(InventarioController, [
      { provide: InventarioRepository, useValue: repo },
    ]);
  });
  afterEach(async () => {
    await app?.close();
  });

  it('forwards search and stock filter', async () => {
    const result = [{ producto_id: 31, existencia: 4, disponible: 3 }];
    repo.listar.mockResolvedValue(result);
    const response = await app.inject({
      url: '/inventario?empresa_id=8&search=Tornillo%20M8&filter=critical',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(result);
    expect(repo.listar).toHaveBeenCalledExactlyOnceWith(8, {
      search: 'Tornillo M8',
      filterLevel: 'critical',
    });
  });

  it('uses default company and optional filters', async () => {
    repo.listar.mockResolvedValue([]);
    const response = await app.inject({ url: '/inventario' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    expect(repo.listar).toHaveBeenCalledExactlyOnceWith(1, {
      search: undefined,
      filterLevel: undefined,
    });
  });

  it('serves inventory KPIs', async () => {
    repo.obtenerKpis.mockResolvedValue({ productos_criticos: 2 });
    const response = await app.inject({ url: '/inventario/kpis?empresa_id=8' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ productos_criticos: 2 });
    expect(repo.obtenerKpis).toHaveBeenCalledExactlyOnceWith(8);
  });

  it.each([0, 15, '15.5'])(
    'converts existencia=%s and returns the actual declared 201 status',
    async (existencia) => {
      repo.ajustarStock.mockResolvedValue({
        producto_id: 31,
        existencia: Number(existencia),
      });
      const response = await app.inject({
        method: 'POST',
        url: '/inventario/31/ajuste?empresa_id=8',
        payload: { existencia, empresa_id: 99 },
      });
      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({
        producto_id: 31,
        existencia: Number(existencia),
      });
      expect(repo.ajustarStock).toHaveBeenCalledExactlyOnceWith(
        31,
        Number(existencia),
        8,
        undefined,
      );
    },
  );

  it.each(['abc', '31.5', '31abc'])(
    'rejects invalid product ID %s in the real pipe',
    async (id) => {
      const response = await app.inject({
        method: 'POST',
        url: `/inventario/${id}/ajuste`,
        payload: { existencia: 1 },
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().message).toContain('numeric string');
      expect(repo.ajustarStock).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ existencia: -1 }, -1],
    [{ existencia: 'incorrecto' }, NaN],
    [{}, NaN],
  ])(
    'serializes simulated invalid stock errors for %j',
    async (payload, converted) => {
      repo.ajustarStock.mockRejectedValue(
        new BadRequestException('Existencia inválida'),
      );
      const response = await app.inject({
        method: 'POST',
        url: '/inventario/31/ajuste',
        payload,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().message).toBe('Existencia inválida');
      expect(repo.ajustarStock).toHaveBeenCalledExactlyOnceWith(
        31,
        converted,
        1,
        undefined,
      );
    },
  );

  it('forwards the chosen variant as a number', async () => {
    repo.ajustarStock.mockResolvedValue({ producto_id: 31 });
    const response = await app.inject({
      method: 'POST',
      url: '/inventario/31/ajuste?empresa_id=8',
      payload: { existencia: 6, variante_id: '12' },
    });
    expect(response.statusCode).toBe(201);
    expect(repo.ajustarStock).toHaveBeenCalledExactlyOnceWith(31, 6, 8, 12);
  });

  it('preserves a repository not-found error', async () => {
    repo.ajustarStock.mockRejectedValue(
      new NotFoundException('Producto no encontrado'),
    );
    const response = await app.inject({
      method: 'POST',
      url: '/inventario/99/ajuste',
      payload: { existencia: 1 },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().message).toBe('Producto no encontrado');
  });

  it('hides unexpected repository errors', async () => {
    repo.obtenerKpis.mockRejectedValue(new Error('private stock query'));
    const response = await app.inject({ url: '/inventario/kpis' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
  });
});
