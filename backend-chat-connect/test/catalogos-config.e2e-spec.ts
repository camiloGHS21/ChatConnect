import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { createProductHttp } from './test-utils/product-http.js';

describe('Catálogos/configuraciones HTTP — routing, payloads and repository errors', () => {
  let http: Awaited<ReturnType<typeof createProductHttp>>;
  beforeEach(async () => {
    http = await createProductHttp();
  });
  afterEach(async () => {
    await http?.app.close();
  });

  it.each([
    ['categorias', 'crearCategoria'],
    ['subcategorias', 'crearSubcategoria'],
    ['marcas', 'crearMarca'],
    ['impuestos', 'crearImpuesto'],
    ['listas-precios', 'crearListaPrecio'],
    ['proveedores', 'crearProveedor'],
    ['atributos', 'crearAtributo'],
    ['componentes', 'crearComponente'],
  ] as const)(
    'POST /productos/%s creates with body company precedence',
    async (path, operation) => {
      const payload = { nombre: 'Catálogo HTTP', empresa_id: 9 };
      const result = { id: 31, ...payload };
      http.repo[operation].mockResolvedValue(result);
      const response = await http.app.inject({
        method: 'POST',
        url: `/productos/${path}?empresa_id=8`,
        payload,
      });
      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual(result);
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(payload, 9);
      expect(http.repo.crearProducto).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['categorias', 'crearCategoria'],
    ['subcategorias', 'crearSubcategoria'],
    ['marcas', 'crearMarca'],
    ['impuestos', 'crearImpuesto'],
    ['listas-precios', 'crearListaPrecio'],
    ['proveedores', 'crearProveedor'],
    ['atributos', 'crearAtributo'],
    ['componentes', 'crearComponente'],
  ] as const)(
    'POST /productos/%s forwards a simulated invalid catalog rejection',
    async (path, operation) => {
      http.repo[operation].mockRejectedValue(
        new BadRequestException('Nombre requerido'),
      );
      const response = await http.app.inject({
        method: 'POST',
        url: `/productos/${path}`,
        payload: {},
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().message).toBe('Nombre requerido');
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith({}, 1);
    },
  );

  it('serves configuration catalogs without confusing the product-by-ID route', async () => {
    const result = {
      categorias: [],
      marcas: [],
      retenciones: [{ id: 4, estado: 'activo' }],
    };
    http.repo.getCatalogosConfiguracion.mockResolvedValue(result);
    const response = await http.app.inject({
      url: '/productos/configuraciones/catalogos?empresa_id=8',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(result);
    expect(http.repo.getCatalogosConfiguracion).toHaveBeenCalledExactlyOnceWith(
      8,
    );
    expect(http.repo.getProductoPorId).not.toHaveBeenCalled();
  });

  it.each([
    ['categorias', 'actualizarCategoria'],
    ['marcas', 'actualizarMarca'],
    ['listas-precios', 'actualizarListaPrecio'],
    ['impuestos', 'actualizarImpuesto'],
  ] as const)(
    'PATCH configuration %s uses query company, not body company',
    async (path, operation) => {
      const payload = { nombre: 'Renombrado', empresa_id: 99 };
      http.repo[operation].mockResolvedValue({ id: 31, nombre: 'Renombrado' });
      const response = await http.app.inject({
        method: 'PATCH',
        url: `/productos/configuraciones/${path}/31?empresa_id=8`,
        payload,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ id: 31, nombre: 'Renombrado' });
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(
        31,
        payload,
        8,
      );
    },
  );

  it.each([
    ['categorias', 'eliminarCategoria'],
    ['marcas', 'eliminarMarca'],
    ['listas-precios', 'eliminarListaPrecio'],
  ] as const)(
    'DELETE configuration %s forwards ID and company',
    async (path, operation) => {
      http.repo[operation].mockResolvedValue({ eliminado: true });
      const response = await http.app.inject({
        method: 'DELETE',
        url: `/productos/configuraciones/${path}/31?empresa_id=8`,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ eliminado: true });
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(31, 8);
    },
  );

  it('preserves conflict errors when deleting a referenced category', async () => {
    http.repo.eliminarCategoria.mockRejectedValue(
      new ConflictException('Categoría en uso'),
    );
    const response = await http.app.inject({
      method: 'DELETE',
      url: '/productos/configuraciones/categorias/31',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().message).toBe('Categoría en uso');
  });

  it.each(['activo', 'inactivo'])(
    'updates a retention to %s through its dedicated repository',
    async (estado) => {
      http.retenciones.actualizarEstado.mockResolvedValue({ id: 4, estado });
      const response = await http.app.inject({
        method: 'PATCH',
        url: '/productos/configuraciones/retenciones/4?empresa_id=8',
        payload: { estado, nombre: 'ignored' },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ id: 4, estado });
      expect(http.retenciones.actualizarEstado).toHaveBeenCalledExactlyOnceWith(
        4,
        estado,
        8,
      );
      expect(http.repo.actualizarProducto).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['4', {}, 400, 'El estado debe ser activo o inactivo', 4, undefined],
    [
      '4',
      { estado: 'desconocido' },
      400,
      'El estado debe ser activo o inactivo',
      4,
      'desconocido',
    ],
    [
      'abc',
      { estado: 'activo' },
      400,
      'id debe ser un entero positivo seguro',
      NaN,
      'activo',
    ],
    [
      '99',
      { estado: 'activo' },
      404,
      'Retención no encontrada para la empresa',
      99,
      'activo',
    ],
  ] as const)(
    'serializes retention rejection for id=%s body=%j',
    async (id, payload, status, message, numericId, state) => {
      http.retenciones.actualizarEstado.mockRejectedValue(
        status === 404
          ? new NotFoundException(message)
          : new BadRequestException(message),
      );
      const response = await http.app.inject({
        method: 'PATCH',
        url: `/productos/configuraciones/retenciones/${id}`,
        payload,
      });
      expect(response.statusCode).toBe(status);
      expect(response.json()).toMatchObject({ statusCode: status, message });
      expect(http.retenciones.actualizarEstado).toHaveBeenCalledExactlyOnceWith(
        numericId,
        state,
        1,
      );
    },
  );

  it.each([
    ['/productos/departamentos', 'getDepartamentos', []],
    ['/productos/ciudades', 'getCiudades', [undefined]],
    ['/productos/ciudades?departamento_id=5', 'getCiudades', [5]],
  ] as const)(
    'GET %s serves geographic catalogs',
    async (url, operation, args) => {
      http.repo[operation].mockResolvedValue([{ id: 1, nombre: 'Geografía' }]);
      const response = await http.app.inject({ url });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([{ id: 1, nombre: 'Geografía' }]);
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(...args);
    },
  );

  it.each([
    ['departamentos', 'crearDepartamento'],
    ['ciudades', 'crearCiudad'],
  ] as const)(
    'POST /productos/%s creates a geographic entry',
    async (path, operation) => {
      const payload = { nombre: 'Geografía', departamento_id: 5 };
      http.repo[operation].mockResolvedValue({ id: 1, ...payload });
      const response = await http.app.inject({
        method: 'POST',
        url: `/productos/${path}`,
        payload,
      });
      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ id: 1, ...payload });
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(payload);
    },
  );
});
