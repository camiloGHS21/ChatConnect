import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DashboardController } from '../src/dashboard/controllers/dashboard.controller.js';
import { DashboardRepository } from '../src/dashboard/repositories/dashboard.repository.js';
import { EmpresaController } from '../src/empresa/controllers/empresa.controller.js';
import { EmpresaRepository } from '../src/empresa/repositories/empresa.repository.js';
import { createHttpApp, mockMethods } from './test-utils/http-app.js';

describe.each(['dashboard', 'inicio'])('%s HTTP', (path) => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () => mockMethods('obtenerResumen');
  beforeEach(async () => {
    repo = makeRepo();
    app = await createHttpApp(DashboardController, [
      { provide: DashboardRepository, useValue: repo },
    ]);
  });
  afterEach(async () => {
    await app?.close();
  });

  it.each([
    ['', 1],
    ['?empresa_id=8', 8],
  ] as const)('returns summary for company %s', async (query, company) => {
    const result = {
      kpis: { total_pedidos: 2 },
      ultimosPedidos: [],
      topProductos: [],
    };
    repo.obtenerResumen.mockResolvedValue(result);
    const response = await app.inject({ url: `/${path}${query}` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(result);
    expect(repo.obtenerResumen).toHaveBeenCalledExactlyOnceWith(company);
  });

  it('does not leak unexpected summary failures', async () => {
    repo.obtenerResumen.mockRejectedValue(new Error('internal SQL'));
    const response = await app.inject({ url: `/${path}` });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
  });
});

describe('Empresa HTTP — profile', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () => mockMethods('obtenerPerfil', 'actualizarPerfil');
  beforeEach(async () => {
    repo = makeRepo();
    app = await createHttpApp(EmpresaController, [
      { provide: EmpresaRepository, useValue: repo },
    ]);
  });
  afterEach(async () => {
    await app?.close();
  });

  it.each([
    ['', 1],
    ['?empresa_id=8', 8],
  ] as const)('gets company profile %s', async (query, company) => {
    repo.obtenerPerfil.mockResolvedValue({
      id: company,
      nombre_comercial: 'Empresa HTTP',
    });
    const response = await app.inject({ url: `/empresa/perfil${query}` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      id: company,
      nombre_comercial: 'Empresa HTTP',
    });
    expect(repo.obtenerPerfil).toHaveBeenCalledExactlyOnceWith(company);
  });

  it('patches the query-scoped profile and serializes dates', async () => {
    const payload = {
      nombre_comercial: 'Empresa HTTP',
      email: 'empresa@example.test',
      empresa_id: 99,
    };
    repo.actualizarPerfil.mockResolvedValue({
      id: 8,
      ...payload,
      updated_at: new Date('2026-01-01T00:00:00Z'),
    });
    const response = await app.inject({
      method: 'PATCH',
      url: '/empresa/perfil?empresa_id=8',
      payload,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().updated_at).toBe('2026-01-01T00:00:00.000Z');
    expect(repo.actualizarPerfil).toHaveBeenCalledExactlyOnceWith(8, payload);
  });

  it.each([
    [
      'GET',
      'obtenerPerfil',
      new NotFoundException('Empresa no encontrada'),
      404,
    ],
    [
      'PATCH',
      'actualizarPerfil',
      new BadRequestException('Correo inválido'),
      400,
    ],
    ['PATCH', 'actualizarPerfil', new Error('private failure'), 500],
  ] as const)(
    'serializes %s repository error',
    async (method, operation, error, status) => {
      repo[operation].mockRejectedValue(error);
      const response = await app.inject({
        method,
        url: '/empresa/perfil',
        ...(method === 'PATCH' ? { payload: {} } : {}),
      });
      expect(response.statusCode).toBe(status);
      expect(response.json().message).toBe(
        status === 500 ? 'Internal server error' : error.message,
      );
    },
  );
});
