import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { createProductHttp } from './test-utils/product-http.js';

describe('Chat/colecciones HTTP — repository boundary only, no Meta or WhatsApp calls', () => {
  let http: Awaited<ReturnType<typeof createProductHttp>>;
  beforeEach(async () => {
    http = await createProductHttp();
  });
  afterEach(async () => {
    await http?.app.close();
  });

  it.each([
    ['/productos/colecciones?empresa_id=8', 'getColeccionesMeta', [8]],
    [
      '/productos/colecciones/meta-001/productos?empresa_id=8',
      'getProductosDeColeccionMeta',
      ['meta-001', 8],
    ],
    [
      '/productos/chat/conversaciones?empresa_id=8',
      'getConversacionesChat',
      [8],
    ],
    [
      '/productos/chat/conversaciones/31/mensajes?empresa_id=8',
      'getMensajesConversacionChat',
      [31, 8],
    ],
    ['/productos/chat/catalogo-disponible', 'getCatalogoDisponibleChat', [1]],
  ] as const)(
    'GET %s preserves IDs and tenant selection',
    async (url, operation, args) => {
      http.repo[operation].mockResolvedValue([{ id: 'fixture' }]);
      const response = await http.app.inject({ url });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([{ id: 'fixture' }]);
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(...args);
      expect(http.repo.getProductoPorId).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'POST',
      '/productos/colecciones?empresa_id=8',
      'crearColeccionMeta',
      {
        name: 'Nueva',
        tipo: 'productos_seleccionados',
        retailerIds: ['PRD-7'],
        empresa_id: 9,
      },
      [
        {
          name: 'Nueva',
          tipo: 'productos_seleccionados',
          retailerIds: ['PRD-7'],
          empresa_id: 9,
        },
        9,
      ],
      201,
    ],
    [
      'DELETE',
      '/productos/colecciones/meta-001?empresa_id=8',
      'eliminarColeccionMeta',
      undefined,
      ['meta-001', 8],
      200,
    ],
    [
      'POST',
      '/productos/colecciones/sincronizar?empresa_id=8',
      'sincronizarColeccionesMeta',
      undefined,
      [8],
      200,
    ],
    [
      'POST',
      '/productos/colecciones/enviar-whatsapp?empresa_id=8',
      'enviarColeccionWhatsApp',
      { telefono: '573000000000', nombreColeccion: 'Nueva', empresa_id: 9 },
      [
        { telefono: '573000000000', nombreColeccion: 'Nueva', empresa_id: 9 },
        9,
      ],
      200,
    ],
    [
      'POST',
      '/productos/chat/conversaciones/obtener-o-crear?empresa_id=8',
      'obtenerOCrearConversacion',
      { cliente_id: '7' },
      [7, 8],
      200,
    ],
    [
      'PATCH',
      '/productos/chat/conversaciones/31/modo?empresa_id=8',
      'cambiarModoConversacion',
      { modo: 'humano' },
      [31, 'humano', 8],
      200,
    ],
    [
      'POST',
      '/productos/chat/conversaciones/31/enviar-texto?empresa_id=8',
      'enviarMensajeTextoChat',
      { texto: 'Hola' },
      [31, 'Hola', 8],
      200,
    ],
    [
      'POST',
      '/productos/chat/conversaciones/31/enviar-producto?empresa_id=8',
      'enviarProductoChat',
      { codigo_interno: 'PRD-7', empresa_id: 9 },
      [31, { codigo_interno: 'PRD-7', empresa_id: 9 }, 9],
      200,
    ],
    [
      'POST',
      '/productos/chat/conversaciones/31/enviar-categorias?empresa_id=8',
      'enviarCategoriasChat',
      { categoria_ids: [7], empresa_id: 9 },
      [31, { categoria_ids: [7], empresa_id: 9 }, 9],
      200,
    ],
    [
      'POST',
      '/productos/chat/conversaciones/31/enviar-catalogo-multicategoria?empresa_id=8',
      'enviarCatalogoMultiCategoria',
      undefined,
      [31, 8],
      200,
    ],
  ] as const)(
    '%s %s delegates without contacting external APIs',
    async (method, url, operation, payload, args, status) => {
      http.repo[operation].mockResolvedValue({ ok: true, id: 'fixture' });
      const response = await http.app.inject({
        method,
        url,
        ...(payload ? { payload } : {}),
      });
      expect(response.statusCode).toBe(status);
      expect(response.json()).toEqual({ ok: true, id: 'fixture' });
      expect(http.repo[operation]).toHaveBeenCalledExactlyOnceWith(...args);
    },
  );

  it.each([
    [
      '/productos/chat/conversaciones/31/enviar-texto',
      'enviarMensajeTextoChat',
      { texto: '' },
      new BadRequestException('Texto requerido'),
      400,
    ],
    [
      '/productos/chat/conversaciones/31/enviar-producto',
      'enviarProductoChat',
      { codigo_interno: 'PRD-99' },
      new NotFoundException('Producto no encontrado'),
      404,
    ],
    [
      '/productos/colecciones/sincronizar',
      'sincronizarColeccionesMeta',
      {},
      new BadGatewayException('Proveedor no disponible'),
      502,
    ],
  ] as const)(
    'propagates a simulated repository failure for %s',
    async (url, operation, payload, error, status) => {
      http.repo[operation].mockRejectedValue(error);
      const response = await http.app.inject({ method: 'POST', url, payload });
      expect(response.statusCode).toBe(status);
      expect(response.json()).toMatchObject({
        statusCode: status,
        message: error.message,
      });
      expect(http.repo[operation]).toHaveBeenCalledTimes(1);
    },
  );
});
