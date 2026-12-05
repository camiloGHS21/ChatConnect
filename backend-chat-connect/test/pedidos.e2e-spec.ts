import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PedidoController } from '../src/pedido/controllers/pedido.controller.js';
import { PedidoRepository } from '../src/pedido/repositories/pedido.repository.js';
import { PedidoCatalogoRepository } from '../src/pedido/repositories/pedido-catalogo.repository.js';
import { PedidoVentaRepository } from '../src/pedido/repositories/pedido-venta.repository.js';
import { createHttpApp, mockMethods } from './test-utils/http-app.js';

describe.each(['pedidos', 'pedido'])(
  '%s HTTP — real routes and pipes',
  (path) => {
    let app: NestFastifyApplication;
    let repo: ReturnType<typeof makeRepo>;
    const makeRepo = () =>
      mockMethods('listar', 'obtenerKpis', 'obtenerPorId', 'actualizarEstado');
    beforeEach(async () => {
      repo = makeRepo();
      app = await createHttpApp(PedidoController, [
        { provide: PedidoRepository, useValue: repo },
        { provide: PedidoVentaRepository, useValue: mockMethods('crear') },
        { provide: PedidoCatalogoRepository, useValue: mockMethods('productos', 'categorias') },
      ]);
    });
    afterEach(async () => {
      await app?.close();
    });

    it('forwards state and decoded search filters', async () => {
      const result = [{ id: 31, numero_pedido: 'PED-000031' }];
      repo.listar.mockResolvedValue(result);
      const response = await app.inject({
        url: `/${path}?empresa_id=8&estado=confirmado&search=PED%20031`,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(result);
      expect(repo.listar).toHaveBeenCalledExactlyOnceWith(8, {
        estado: 'confirmado',
        search: 'PED 031',
      });
    });

    it('defaults company and optional filters', async () => {
      repo.listar.mockResolvedValue([]);
      const response = await app.inject({ url: `/${path}` });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([]);
      expect(repo.listar).toHaveBeenCalledExactlyOnceWith(1, {
        estado: undefined,
        search: undefined,
      });
    });

    it('serves literal KPIs rather than parsing it as an ID', async () => {
      repo.obtenerKpis.mockResolvedValue({ total: 4 });
      const response = await app.inject({ url: `/${path}/kpis` });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ total: 4 });
      expect(repo.obtenerKpis).toHaveBeenCalledExactlyOnceWith(1);
      expect(repo.obtenerPorId).not.toHaveBeenCalled();
    });

    it('gets an order detail with its items', async () => {
      repo.obtenerPorId.mockResolvedValue({
        id: 31,
        items: [{ producto_id: 7 }],
      });
      const response = await app.inject({ url: `/${path}/31?empresa_id=8` });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ id: 31, items: [{ producto_id: 7 }] });
      expect(repo.obtenerPorId).toHaveBeenCalledExactlyOnceWith(31, 8);
    });

    it('patches state and optional comment without passing body company', async () => {
      repo.actualizarEstado.mockResolvedValue({ id: 31, estado: 'confirmado' });
      const response = await app.inject({
        method: 'PATCH',
        url: `/${path}/31/estado?empresa_id=8`,
        payload: {
          estado: 'confirmado',
          comentario: 'Pago validado',
          empresa_id: 99,
        },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ id: 31, estado: 'confirmado' });
      expect(repo.actualizarEstado).toHaveBeenCalledExactlyOnceWith(
        31,
        8,
        'confirmado',
        'Pago validado',
      );
    });

    it.each(['abc', '31.2', '31abc'])(
      'rejects invalid ID %s before repository calls',
      async (id) => {
        const detail = await app.inject({ url: `/${path}/${id}` });
        const update = await app.inject({
          method: 'PATCH',
          url: `/${path}/${id}/estado`,
          payload: { estado: 'confirmado' },
        });
        expect(detail.statusCode).toBe(400);
        expect(update.statusCode).toBe(400);
        expect(repo.obtenerPorId).not.toHaveBeenCalled();
        expect(repo.actualizarEstado).not.toHaveBeenCalled();
      },
    );

    it.each([{}, { estado: 'desconocido' }])(
      'forwards simulated invalid state rejection for %j',
      async (payload) => {
        repo.actualizarEstado.mockRejectedValue(
          new BadRequestException('Estado no permitido'),
        );
        const response = await app.inject({
          method: 'PATCH',
          url: `/${path}/31/estado`,
          payload,
        });
        expect(response.statusCode).toBe(400);
        expect(response.json().message).toBe('Estado no permitido');
        expect(repo.actualizarEstado).toHaveBeenCalledExactlyOnceWith(
          31,
          1,
          'estado' in payload ? payload.estado : undefined,
          undefined,
        );
      },
    );

    it('preserves not-found detail errors', async () => {
      repo.obtenerPorId.mockRejectedValue(
        new NotFoundException('Pedido no encontrado'),
      );
      const response = await app.inject({ url: `/${path}/99` });
      expect(response.statusCode).toBe(404);
      expect(response.json().message).toBe('Pedido no encontrado');
    });

    it('sanitizes unexpected state update errors', async () => {
      repo.actualizarEstado.mockRejectedValue(
        new Error('private transaction failure'),
      );
      const response = await app.inject({
        method: 'PATCH',
        url: `/${path}/31/estado`,
        payload: { estado: 'confirmado' },
      });
      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        statusCode: 500,
        message: 'Internal server error',
      });
    });
  },
);
