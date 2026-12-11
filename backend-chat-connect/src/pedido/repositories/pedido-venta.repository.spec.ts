import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { MARCA_BORRADOR, PedidoVentaRepository } from './pedido-venta.repository.js';
import { MARCA_RESERVA, liquidarReserva } from './pedido-inventario.helper.js';
import { precioBaseVariante, resolverOpciones } from './venta-opciones.helper.js';

describe('PedidoVentaRepository', () => {
  const query = vi.fn();
  const em = { query } as any;
  const transaction = vi.fn(async (cb: any) => cb(em));
  const repo = new PedidoVentaRepository({ query, transaction } as unknown as DataSource);
  let disponible: number;

  const llamada = (fragmento: string) => query.mock.calls.find(([sql]) => sql.includes(fragmento));

  beforeEach(() => {
    vi.clearAllMocks();
    disponible = 10;
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.tercero')) return [{ id_tercero: '5' }];
      if (sql.includes('FROM public.producto p')) {
        return [{
          id_producto: '1', nombre: 'Taladro', precio_base: '1000', maneja_inventario: true,
          impuestos: [{ id: 3, nombre: 'IVA', porcentaje: 19, valor_fijo: 0 }],
        }];
      }
      if (sql.includes('FOR UPDATE')) return [{ id_inventario: '9', existencia: disponible, reservado: 0 }];
      if (sql.includes('INSERT INTO public.pedido (')) return [{ id_pedido: '31' }];
      if (sql.includes('INSERT INTO public.pedido_detalle (')) return [{ id_pedido_detalle: '40' }];
      return [];
    });
  });

  it('calcula totales en el servidor, agrupa líneas repetidas y reserva el stock', async () => {
    const id = await repo.crear(
      { cliente_id: 5, estado: 'confirmado', descuento_porcentaje: 10, items: [{ producto_id: 1, cantidad: 1 }, { producto_id: 1, cantidad: 1 }] },
      1,
    );

    expect(id).toBe(31);
    expect(llamada('SET reservado = reservado + $1')![1]).toEqual([2, '9']);
    expect(llamada('INSERT INTO public.pedido (')![1]).toEqual([1, 5, 'tienda', null, 2000, 200, 342, 2142, 'confirmado', null]);
    expect(llamada('INSERT INTO public.pedido_estado')![1]).toEqual([31, 'confirmado', MARCA_RESERVA]);
    expect(llamada('INSERT INTO public.pedido_detalle (')![1]).toEqual([31, 1, 2, 1000, 200, 342, 2142, null]);
  });

  it('un borrador no reserva inventario y queda anotado en el historial', async () => {
    await repo.crear({ cliente_id: 5, estado: 'borrador', items: [{ producto_id: 1, cantidad: 3 }] }, 1);

    expect(llamada('SET reservado = reservado + $1')).toBeUndefined();
    expect(llamada('INSERT INTO public.pedido (')![1][8]).toBe('borrador');
    expect(llamada('INSERT INTO public.pedido_estado')![1]).toEqual([31, 'borrador', MARCA_BORRADOR]);
  });

  describe('editar', () => {
    const conPedido = (estado: string) => {
      const base = query.getMockImplementation()!;
      query.mockImplementation(async (sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT estado FROM public.pedido')) return estado ? [{ estado }] : [];
        if (sql.includes('FROM public.pedido_estado')) return [{}];
        if (sql.includes('FROM public.pedido_detalle')) return [{ producto_id: 1, cantidad: 2 }];
        if (sql.includes('FOR UPDATE')) return [{ id_inventario: '9', existencia: 10, reservado: estado === 'confirmado' ? 2 : 0 }];
        return base(sql, params);
      });
    };

    it('confirma un borrador: reserva el inventario y actualiza el pedido sin crear otro', async () => {
      conPedido('borrador');

      await repo.actualizar(31, { cliente_id: 5, estado: 'confirmado', items: [{ producto_id: 1, cantidad: 2 }] }, 1);

      expect(llamada('INSERT INTO public.pedido (')).toBeUndefined();
      expect(llamada('UPDATE public.pedido SET')![1].slice(0, 2)).toEqual([31, 1]);
      expect(llamada('SET reservado = reservado + $1')![1]).toEqual([2, '9']);
      expect(llamada('DELETE FROM public.pedido_detalle')![1]).toEqual([31]);
    });

    it('al editar un pedido confirmado libera su reserva antes de reservar la nueva', async () => {
      conPedido('confirmado');

      await repo.actualizar(31, { cliente_id: 5, estado: 'confirmado', items: [{ producto_id: 1, cantidad: 2 }] }, 1);

      const sqls = query.mock.calls.map(([sql]) => sql as string);
      const libera = sqls.findIndex((q) => q.includes('SET reservado = reservado - $1'));
      const reserva = sqls.findIndex((q) => q.includes('SET reservado = reservado + $1'));
      expect(libera).toBeGreaterThanOrEqual(0);
      expect(libera).toBeLessThan(reserva);
    });

    it.each([
      ['despachado', 'confirmado', 'Solo se pueden editar'],
      ['confirmado', 'borrador', 'no vuelve a borrador'],
    ])('rechaza editar un pedido %s como %s', async (actual, nuevo, mensaje) => {
      conPedido(actual);

      await expect(
        repo.actualizar(31, { cliente_id: 5, estado: nuevo as 'borrador' | 'confirmado', items: [{ producto_id: 1, cantidad: 1 }] }, 1),
      ).rejects.toThrow(mensaje);
      expect(llamada('UPDATE public.pedido SET')).toBeUndefined();
    });

    it('avisa si el pedido no existe', async () => {
      conPedido('');
      await expect(repo.actualizar(99, { items: [{ producto_id: 1, cantidad: 1 }] }, 1)).rejects.toThrow('no encontrado');
    });
  });

  it('rechaza la sobreventa sin insertar el pedido', async () => {
    disponible = 1;

    await expect(repo.crear({ cliente_id: 5, items: [{ producto_id: 1, cantidad: 2 }] }, 1)).rejects.toThrow('Stock insuficiente');

    expect(llamada('INSERT INTO public.pedido (')).toBeUndefined();
  });

  it.each([
    [{ items: [] }],
    [{ items: [{ producto_id: 1, cantidad: 0 }] }],
    [{ items: [{ producto_id: 1, cantidad: 1 }], descuento_porcentaje: 101 }],
    [{ items: [{ producto_id: 1, cantidad: 1 }], tipo_entrega: 'domicilio' as const }],
  ])('valida la solicitud antes de abrir la transacción: %j', async (dto) => {
    await expect(repo.crear(dto, 1)).rejects.toThrow(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['entregado', [2, 2, '9']],
    ['cancelado', [2, 0, '9']],
  ])('al quedar %s cierra la reserva', async (estado, esperado) => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.pedido_estado')) return [{}];
      if (sql.includes('FROM public.pedido_detalle')) return [{ producto_id: 1, cantidad: 2 }];
      if (sql.includes('FOR UPDATE')) return [{ id_inventario: '9', existencia: 10, reservado: 2 }];
      return [];
    });

    await liquidarReserva(em, 1, 31, 'confirmado', estado);

    expect(llamada('SET reservado = reservado - $1')![1]).toEqual(esperado);
  });

  it('no toca el inventario de pedidos sin reserva y no reabre uno cerrado con reserva', async () => {
    query.mockResolvedValue([]);
    await liquidarReserva(em, 1, 31, 'confirmado', 'cancelado');
    expect(query).toHaveBeenCalledTimes(1);

    query.mockResolvedValue([{}]);
    await expect(liquidarReserva(em, 1, 31, 'cancelado', 'pendiente')).rejects.toThrow(BadRequestException);
  });

  it('despeja la base del precio de una variante, que incluye impuestos', () => {
    const iva = [{ id: 1, nombre: 'IVA', porcentaje: 19, valor_fijo: 0 }];
    expect(precioBaseVariante(285000, 1000, iva)).toBe(239495.8);
    expect(precioBaseVariante(null, 1000, iva)).toBe(1000);
  });

  it('exige variante y atributos obligatorios y arma la nota con el SKU', () => {
    const producto = {
      nombre: 'Taladro',
      atributos: [{ id: 1, nombre: 'Voltaje', obligatorio: true, multiple: false, componentes: [{ id: 11, nombre: '110V', valor: null }, { id: 12, nombre: '220V', valor: null }] }],
      variantes: [{ id: 3, sku: 'TAL-110', codigo_barras: '', referencia: '', precio_final: 1190, componentes: [11] }],
    };

    expect(resolverOpciones(producto, 3, []).nota).toBe('Voltaje: 110V · SKU: TAL-110');
    expect(() => resolverOpciones(producto, null, [11])).toThrow('Elige una variante');
    expect(() => resolverOpciones(producto, 3, [12])).toThrow('Solo puedes elegir una opción');
    expect(() => resolverOpciones(producto, 3, [99])).toThrow('no pertenecen');
    expect(() => resolverOpciones({ ...producto, variantes: [] }, null, [])).toThrow('Selecciona Voltaje');
  });
});
