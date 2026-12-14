import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { createProductHttp } from './test-utils/product-http.js';

describe('Productos HTTP — CRUD contracts with repository doubles', () => {
  let http: Awaited<ReturnType<typeof createProductHttp>>;
  beforeEach(async () => {
    http = await createProductHttp();
  });
  afterEach(async () => {
    await http?.app.close();
  });

  it('edita y elimina atributos y opciones de la empresa', async () => {
    http.atributos.editarAtributo.mockResolvedValue({ id: 22, nombre: 'Talla' });
    http.atributos.eliminarAtributo.mockResolvedValue({ id: 22 });
    http.atributos.eliminarComponente.mockResolvedValue({ id: 7 });
    const edicion = await http.app.inject({
      method: 'PATCH', url: '/productos/atributos/22?empresa_id=8', payload: { nombre: 'Talla' },
    });
    expect(edicion.statusCode).toBe(200);
    expect(http.atributos.editarAtributo).toHaveBeenCalledWith(22, { nombre: 'Talla' }, 8);
    await http.app.inject({ method: 'DELETE', url: '/productos/atributos/22?empresa_id=8' });
    expect(http.atributos.eliminarAtributo).toHaveBeenCalledWith(22, 8);
    await http.app.inject({ method: 'DELETE', url: '/productos/componentes/7?empresa_id=8' });
    expect(http.atributos.eliminarComponente).toHaveBeenCalledWith(7, 8);
  });

  it.each([
    ['/productos', 'getProductos', [1], [{ id: 31, nombre: 'Tornillo' }]],
    ['/productos?empresa_id=8', 'getProductos', [8], []],
    ['/productos/31?empresa_id=8', 'getProductoPorId', [31, 8], { id: 31 }],
    [
      '/productos/siguiente-codigo',
      'getSiguienteCodigo',
      [1],
      { codigo: 'PRD-000001' },
    ],
    [
      '/productos/catalogos?empresa_id=8',
      'getCatalogos',
      [8],
      { categorias: [], retenciones: [] },
    ],
  ] as const)(
    'GET %s dispatches the intended route',
    async (url, method, args, result) => {
      http.repo[method].mockResolvedValue(result);
      const response = await http.app.inject({ url });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(result);
      expect(http.repo[method]).toHaveBeenCalledExactlyOnceWith(...args);
    },
  );

  it.each([
    [{ nombre: 'Tornillo', empresa_id: 9 }, '?empresa_id=8', 9],
    [{ nombre: 'Tornillo' }, '?empresa_id=8', 8],
    [{ nombre: 'Tornillo' }, '', 1],
  ] as const)(
    'creates a product with body/query/default company precedence %j',
    async (payload, query, company) => {
      const result = { id: 31, ...payload, empresa_id: company };
      http.repo.crearProducto.mockResolvedValue(result);
      const response = await http.app.inject({
        method: 'POST',
        url: `/productos${query}`,
        payload,
      });
      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual(result);
      expect(http.repo.crearProducto).toHaveBeenCalledExactlyOnceWith(
        payload,
        company,
      );
    },
  );

  it.each(['PUT', 'PATCH'] as const)(
    '%s updates using the same repository operation',
    async (method) => {
      const payload = {
        nombre: 'Nuevo',
        empresa_id: 9,
        retenciones: [
          { retencion_id: 4, tipo: 'PORCENTAJE', porcentaje: 2.5 },
          { retencion_id: 5, tipo: 'VALOR_FIJO', valor_fijo: 100 },
        ],
      };
      http.repo.actualizarProducto.mockResolvedValue({ id: 31, ...payload });
      const response = await http.app.inject({
        method,
        url: '/productos/31?empresa_id=8',
        payload,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ id: 31, ...payload });
      expect(http.repo.actualizarProducto).toHaveBeenCalledExactlyOnceWith(
        31,
        payload,
        9,
      );
    },
  );

  it.each([
    ['DELETE', '/productos/31?empresa_id=8', 'eliminarProducto', [31, 8]],
    [
      'DELETE',
      '/productos/todos?empresa_id=8',
      'eliminarTodosLosProductos',
      [8],
    ],
    ['POST', '/productos/eliminar-todos', 'eliminarTodosLosProductos', [1]],
    ['POST', '/productos/seed-ferreteria?empresa_id=8', 'seedFerreteria', [8]],
    [
      'POST',
      '/productos/31/sync-meta?empresa_id=8',
      'sincronizarConMetaCatalog',
      [31, 8],
    ],
  ] as const)(
    '%s %s preserves explicit 200 status',
    async (method, url, operation, args) => {
      http.repo[operation].mockResolvedValue({ ok: true });
      const response = await http.app.inject({ method, url });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ok: true });
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(...args);
      if (url.includes('/todos'))
        expect(http.repo.eliminarProducto).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'POST',
      '/productos',
      'crearProducto',
      new BadRequestException('Producto inválido'),
      400,
    ],
    [
      'POST',
      '/productos',
      'crearProducto',
      new ConflictException('Código duplicado'),
      409,
    ],
    [
      'GET',
      '/productos/99',
      'getProductoPorId',
      new NotFoundException('Producto no encontrado'),
      404,
    ],
    [
      'PATCH',
      '/productos/31',
      'actualizarProducto',
      new BadRequestException('Retención inactiva'),
      400,
    ],
    [
      'DELETE',
      '/productos/31',
      'eliminarProducto',
      new NotFoundException('Producto no encontrado'),
      404,
    ],
  ] as const)(
    'serializes repository rejection %s %s as %s',
    async (method, url, operation, error, status) => {
      http.repo[operation].mockRejectedValue(error);
      const response = await http.app.inject({
        method,
        url,
        ...(method === 'POST' || method === 'PATCH' ? { payload: {} } : {}),
      });
      expect(response.statusCode).toBe(status);
      expect(response.json()).toMatchObject({
        statusCode: status,
        message: error.message,
      });
      expect(http.repo[operation]).toHaveBeenCalledTimes(1);
    },
  );

  it('does not leak internal repository errors', async () => {
    http.repo.getProductos.mockRejectedValue(
      new Error('password=private SQL query'),
    );
    const response = await http.app.inject({ url: '/productos' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
  });

  it('rejects malformed JSON before invoking the repository', async () => {
    const response = await http.app.inject({
      method: 'POST',
      url: '/productos',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });
    expect(response.statusCode).toBe(400);
    expect(http.repo.crearProducto).not.toHaveBeenCalled();
  });

  it('documents that product IDs currently use parseInt, not a rejecting pipe', async () => {
    http.repo.getProductoPorId.mockRejectedValue(
      new BadRequestException('ID inválido'),
    );
    const response = await http.app.inject({ url: '/productos/no-numero' });
    expect(response.statusCode).toBe(400);
    expect(http.repo.getProductoPorId).toHaveBeenCalledExactlyOnceWith(NaN, 1);
  });

  it('returns 404 for an unregistered endpoint', async () => {
    const response = await http.app.inject({ url: '/productos/31/no-existe' });
    expect(response.statusCode).toBe(404);
    expect(http.repo.getProductoPorId).not.toHaveBeenCalled();
  });
});
