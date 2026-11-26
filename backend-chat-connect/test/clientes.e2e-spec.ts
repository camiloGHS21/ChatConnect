import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ClienteController } from '../src/cliente/controllers/cliente.controller.js';
import { ClienteRepository } from '../src/cliente/repositories/cliente.repository.js';
import { createHttpApp, mockMethods } from './test-utils/http-app.js';

describe.each(['clientes', 'cliente'])(
  '%s HTTP — aliases, pipes and repository boundary',
  (path) => {
    let app: NestFastifyApplication;
    let repo: ReturnType<typeof makeRepo>;
    const makeRepo = () =>
      mockMethods(
        'listar',
        'obtenerKpis',
        'obtenerPorId',
        'crear',
        'actualizar',
      );
    beforeEach(async () => {
      repo = makeRepo();
      app = await createHttpApp(ClienteController, [
        { provide: ClienteRepository, useValue: repo },
      ]);
    });
    afterEach(async () => {
      await app?.close();
    });

    it('decodes search, converts company ID and returns the repository response', async () => {
      const result = { clientes: [{ id: 7, nombre: 'José Pérez' }], total: 1 };
      repo.listar.mockResolvedValue(result);
      const response = await app.inject({
        url: `/${path}?empresa_id=8&search=Jos%C3%A9%20P%C3%A9rez`,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(result);
      expect(repo.listar).toHaveBeenCalledExactlyOnceWith(8, {
        search: 'José Pérez',
      });
    });

    it('defaults company and preserves an empty response', async () => {
      repo.listar.mockResolvedValue([]);
      const response = await app.inject({ url: `/${path}` });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([]);
      expect(repo.listar).toHaveBeenCalledExactlyOnceWith(1, {
        search: undefined,
      });
    });

    it('resolves the literal KPI route before the numeric detail route', async () => {
      repo.obtenerKpis.mockResolvedValue({ total: 3 });
      const response = await app.inject({ url: `/${path}/kpis?empresa_id=8` });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ total: 3 });
      expect(repo.obtenerKpis).toHaveBeenCalledExactlyOnceWith(8);
      expect(repo.obtenerPorId).not.toHaveBeenCalled();
    });

    it('gets a numeric customer detail', async () => {
      repo.obtenerPorId.mockResolvedValue({ id: 7, pedidos: [] });
      const response = await app.inject({ url: `/${path}/7?empresa_id=8` });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ id: 7, pedidos: [] });
      expect(repo.obtenerPorId).toHaveBeenCalledExactlyOnceWith(7, 8);
    });

    it('creates with 201 and scopes company from the query rather than body', async () => {
      const payload = {
        nombre: 'Cliente HTTP',
        email: 'cliente@example.test',
        empresa_id: 99,
      };
      repo.crear.mockResolvedValue({ id: 7, ...payload });
      const response = await app.inject({
        method: 'POST',
        url: `/${path}?empresa_id=8`,
        payload,
      });
      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ id: 7, ...payload });
      expect(repo.crear).toHaveBeenCalledExactlyOnceWith(payload, 8);
    });

    it('patches a customer and uses the default company', async () => {
      const payload = { telefono: '573000000000' };
      repo.actualizar.mockResolvedValue({ id: 7, ...payload });
      const response = await app.inject({
        method: 'PATCH',
        url: `/${path}/7`,
        payload,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ id: 7, ...payload });
      expect(repo.actualizar).toHaveBeenCalledExactlyOnceWith(7, payload, 1);
    });

    it.each(['abc', '7.5', '7abc'])(
      'rejects invalid path ID %s with the real ParseIntPipe',
      async (id) => {
        for (const method of ['GET', 'PATCH'] as const) {
          const response = await app.inject({
            method,
            url: `/${path}/${id}`,
            ...(method === 'PATCH' ? { payload: {} } : {}),
          });
          expect(response.statusCode).toBe(400);
          expect(response.json().message).toContain('numeric string');
        }
        expect(repo.obtenerPorId).not.toHaveBeenCalled();
        expect(repo.actualizar).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['POST', '', 'crear', new BadRequestException('Nombre requerido'), 400],
      ['POST', '', 'crear', new ConflictException('Documento duplicado'), 409],
      [
        'GET',
        '/99',
        'obtenerPorId',
        new NotFoundException('Cliente no encontrado'),
        404,
      ],
      [
        'PATCH',
        '/99',
        'actualizar',
        new NotFoundException('Cliente no encontrado'),
        404,
      ],
    ] as const)(
      'serializes %s repository failure as %i',
      async (method, suffix, operation, error, status) => {
        repo[operation].mockRejectedValue(error);
        const response = await app.inject({
          method,
          url: `/${path}${suffix}`,
          ...(method !== 'GET' ? { payload: {} } : {}),
        });
        expect(response.statusCode).toBe(status);
        expect(response.json()).toMatchObject({
          statusCode: status,
          message: error.message,
        });
      },
    );

    it('sanitizes unexpected list failures', async () => {
      repo.listar.mockRejectedValue(new Error('SQL secret'));
      const response = await app.inject({ url: `/${path}` });
      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        statusCode: 500,
        message: 'Internal server error',
      });
    });
  },
);
