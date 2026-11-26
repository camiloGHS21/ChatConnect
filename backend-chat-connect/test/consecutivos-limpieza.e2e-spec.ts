import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConsecutivoController } from '../src/consecutivo/controllers/consecutivo.controller.js';
import { ConsecutivoRepository } from '../src/consecutivo/repositories/consecutivo.repository.js';
import { EmpresaLimpiezaController } from '../src/producto/controllers/empresa-limpieza.controller.js';
import { EmpresaLimpiezaRepository } from '../src/producto/repositories/empresa-limpieza.repository.js';
import { createHttpApp, mockMethods } from './test-utils/http-app.js';

describe('Consecutivos HTTP — explicit repository double, no bootstrap SQL', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () => mockMethods('listar', 'actualizar');
  beforeEach(async () => {
    repo = makeRepo();
    app = await createHttpApp(ConsecutivoController, [
      { provide: ConsecutivoRepository, useValue: repo },
    ]);
  });
  afterEach(async () => {
    await app?.close();
  });

  it.each([
    ['', 1],
    ['?empresa_id=8', 8],
  ] as const)('lists company-scoped numbering %s', async (query, company) => {
    const result = [{ id: 4, modulo: 'producto', siguiente: 'PRD-000001' }];
    repo.listar.mockResolvedValue(result);
    const response = await app.inject({ url: `/consecutivos${query}` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(result);
    expect(repo.listar).toHaveBeenCalledExactlyOnceWith(company);
  });

  it('patches numeric ID, selected company and the numbering DTO', async () => {
    const payload = { prefijo: 'P-', consecutivo_actual: 20, longitud: 6 };
    repo.actualizar.mockResolvedValue({ id: 4, siguiente: 'P-000021' });
    const response = await app.inject({
      method: 'PATCH',
      url: '/consecutivos/4?empresa_id=8',
      payload,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: 4, siguiente: 'P-000021' });
    expect(repo.actualizar).toHaveBeenCalledExactlyOnceWith(4, 8, payload);
  });

  it.each([
    ['4', { longitud: 21 }, 400, 4],
    ['abc', {}, 400, NaN],
    ['99', {}, 404, 99],
  ] as const)(
    'serializes simulated validation/not-found errors for %s %j',
    async (id, payload, status, parsed) => {
      const message =
        status === 404 ? 'Configuración no encontrada' : 'Consecutivo inválido';
      repo.actualizar.mockRejectedValue(
        status === 404
          ? new NotFoundException(message)
          : new BadRequestException(message),
      );
      const response = await app.inject({
        method: 'PATCH',
        url: `/consecutivos/${id}`,
        payload,
      });
      expect(response.statusCode).toBe(status);
      expect(response.json()).toMatchObject({ statusCode: status, message });
      expect(repo.actualizar).toHaveBeenCalledExactlyOnceWith(
        parsed,
        1,
        payload,
      );
    },
  );
});

describe('Empresa datos HTTP — destructive operations are mocked, never executed', () => {
  let app: NestFastifyApplication;
  let repo: ReturnType<typeof makeRepo>;
  const makeRepo = () => mockMethods('getResumenDatos', 'purgarDatos');
  beforeEach(async () => {
    repo = makeRepo();
    app = await createHttpApp(EmpresaLimpiezaController, [
      { provide: EmpresaLimpiezaRepository, useValue: repo },
    ]);
  });
  afterEach(async () => {
    await app?.close();
  });

  it('gets the selected company summary', async () => {
    repo.getResumenDatos.mockResolvedValue({ productos: 3, clientes: 2 });
    const response = await app.inject({
      url: '/empresa-datos/resumen?empresa_id=8',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ productos: 3, clientes: 2 });
    expect(repo.getResumenDatos).toHaveBeenCalledExactlyOnceWith(8);
  });

  it.each([
    [{ empresa_id: 9, confirmacion: 'ELIMINAR' }, '?empresa_id=8', 9],
    [{ confirmacion: 'ELIMINAR' }, '?empresa_id=8', 8],
    [{ confirmacion: 'ELIMINAR' }, '', 1],
  ] as const)(
    'delegates purge DTO with company precedence %j',
    async (payload, query, company) => {
      repo.purgarDatos.mockResolvedValue({ ok: true });
      const response = await app.inject({
        method: 'POST',
        url: `/empresa-datos/purgar${query}`,
        payload,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ok: true });
      expect(repo.purgarDatos).toHaveBeenCalledExactlyOnceWith(
        payload,
        company,
      );
    },
  );

  it('preserves simulated invalid confirmation rejection', async () => {
    repo.purgarDatos.mockRejectedValue(
      new BadRequestException('Confirmación requerida'),
    );
    const response = await app.inject({
      method: 'POST',
      url: '/empresa-datos/purgar',
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toBe('Confirmación requerida');
  });

  it('sanitizes unexpected purge failures', async () => {
    repo.purgarDatos.mockRejectedValue(new Error('private SQL failure'));
    const response = await app.inject({
      method: 'POST',
      url: '/empresa-datos/purgar',
      payload: {},
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
  });
});
