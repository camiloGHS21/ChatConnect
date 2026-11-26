import { describe, beforeEach, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { ClienteRepository } from './cliente.repository.js';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('ClienteRepository', () => {
  let repo: ClienteRepository;
  const mockQuery = vi.fn();
  const mockDataSource = {
    query: mockQuery,
  } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new ClienteRepository(mockDataSource);
  });

  it('listar retorna clientes formateados con pedidos y total_compras', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        id: '179',
        id_tercero: '179',
        tipo_persona: 'natural',
        tipo_tercero: 'cliente',
        nombre: 'Camilo Grajales',
        primer_nombre: 'Camilo',
        apellido: 'Grajales',
        whatsapp: '573182483607',
        pedidos_count: '5',
        total_compras: '125000',
        ciudad: 'Guática',
      },
    ]);

    const res = await repo.listar(1);
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe(179);
    expect(res[0].pedidos_count).toBe(5);
    expect(res[0].total_compras).toBe(125000);
    expect(res[0].nombre).toBe('Camilo Grajales');
  });

  it('obtenerKpis calcula porcentajes y métricas correctamente', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        total_clientes: '10',
        georreferenciados_count: '8',
        pedidos_formalizados: '25',
        ventas_whatsapp: '1500000',
      },
    ]);

    const kpis = await repo.obtenerKpis(1);
    expect(kpis.total_clientes).toBe(10);
    expect(kpis.georreferenciados_porcentaje).toBe(80);
    expect(kpis.pedidos_formalizados).toBe(25);
    expect(kpis.ventas_whatsapp).toBe(1500000);
  });

  it('obtenerPorId lanza NotFoundException si no existe el cliente', async () => {
    mockQuery.mockResolvedValueOnce([]);
    await expect(repo.obtenerPorId(999, 1)).rejects.toThrow(NotFoundException);
  });

  it('crear valida que se pase nombre para persona natural', async () => {
    await expect(repo.crear({ tipo_persona: 'natural', nombre: '', apellido: '' }, 1))
      .rejects.toThrow(BadRequestException);
  });

  it('listar mapea latitud/longitud numéricas y limpia el whatsapp', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        id: '179',
        id_tercero: '179',
        tipo_persona: 'natural',
        nombre: 'Camilo',
        apellido: 'Grajales',
        whatsapp: '+57 318 248 3607',
        numero_documento: '282928',
        latitud: '5.3181400',
        longitud: '-75.7868400',
        ciudad: 'Guática',
        departamento: 'Risaralda',
        direccion: 'Sanclemente',
        pedidos_count: '1',
        total_compras: '68000',
      },
    ]);

    const [cliente] = await repo.listar(1);
    expect(cliente.latitud).toBeCloseTo(5.31814, 5);
    expect(cliente.longitud).toBeCloseTo(-75.78684, 5);
    expect(cliente.whatsapp_raw).toBe('573182483607');
    expect(cliente.documento).toBe('282928');
    expect(cliente.pedidos_count).toBe(1);
    expect(cliente.total_compras).toBe(68000);
  });

  it('listar devuelve latitud/longitud en null cuando no existen', async () => {
    mockQuery.mockResolvedValueOnce([
      {
        id: '1',
        id_tercero: '1',
        nombre: 'Sin geo',
        latitud: null,
        longitud: null,
        pedidos_count: '0',
        total_compras: '0',
      },
    ]);

    const [cliente] = await repo.listar(1);
    expect(cliente.latitud).toBeNull();
    expect(cliente.longitud).toBeNull();
  });

  it('listar aplica el filtro de búsqueda como parámetro LIKE', async () => {
    mockQuery.mockResolvedValueOnce([]);

    await repo.listar(1, { search: 'Guática' });

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('LIKE');
    expect(params).toEqual([1, '%guática%']);
  });

  it('obtenerPorId retorna la ficha con coordenadas y su historial de pedidos', async () => {
    mockQuery
      .mockResolvedValueOnce([
        {
          id: '179',
          tipo_persona: 'natural',
          tipo_tercero: 'cliente',
          nombre: 'Camilo',
          apellido: 'Grajales',
          whatsapp: '573182483607',
          latitud: '5.31814',
          longitud: '-75.78684',
          ciudad: 'Guática',
          departamento: 'Risaralda',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: '10',
          numero_pedido: 'PED-10',
          fecha: '16/10/2026 09:00 AM',
          tipo_entrega: 'domicilio',
          total: '68000',
          estado: 'pagado',
          subtotal: '68000',
          envio: '0',
          items_count: '2',
        },
      ]);

    const detalle = await repo.obtenerPorId(179, 1);
    expect(detalle.latitud).toBeCloseTo(5.31814, 5);
    expect(detalle.longitud).toBeCloseTo(-75.78684, 5);
    expect(detalle.pedidos).toHaveLength(1);
    expect(detalle.pedidos_count).toBe(1);
    expect(detalle.total_compras).toBe(68000);
    expect(detalle.pedidos[0].numero_pedido).toBe('PED-10');
  });

  it('crear rechaza un documento ya existente', async () => {
    mockQuery.mockResolvedValueOnce([{ id_tercero: 1 }]);

    await expect(repo.crear({ tipo_persona: 'natural', nombre: 'Ana', numero_documento: '123' }, 1))
      .rejects.toThrow(BadRequestException);
  });

  it('crear rechaza un whatsapp ya registrado', async () => {
    mockQuery.mockResolvedValueOnce([{ id_tercero: 2 }]);

    await expect(repo.crear({ tipo_persona: 'natural', nombre: 'Ana', whatsapp: '3001234567' }, 1))
      .rejects.toThrow(BadRequestException);
  });

  it('crear persiste el cliente y retorna el registro mapeado', async () => {
    mockQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id_tercero: 179,
          tipo_persona: 'natural',
          tipo_tercero: 'cliente',
          nombre: 'Camilo',
          apellido: 'Grajales',
          email: 'camilo@correo.com',
          whatsapp: '573182483607',
          numero_documento: '282928',
          digito_verificacion: null,
          ciudad: 'Guática',
          departamento: 'Risaralda',
          direccion: 'Sanclemente',
          created_at: '2026-10-16',
        },
      ]);

    const creado = await repo.crear(
      { tipo_persona: 'natural', nombre: 'Camilo', apellido: 'Grajales', whatsapp: '573182483607', latitud: 5.31814, longitud: -75.78684 },
      1,
    );
    expect(creado.id).toBe(179);
    expect(creado.nombre).toBe('Camilo Grajales');
    expect(creado.whatsapp_raw).toBe('573182483607');
    expect(creado.ciudad).toBe('Guática');
  });

  it('actualizar lanza NotFoundException si el cliente no existe', async () => {
    mockQuery.mockResolvedValueOnce([]);

    await expect(repo.actualizar(999, { ciudad: 'Pereira' }, 1)).rejects.toThrow(NotFoundException);
  });

  it('actualizar incluye latitud y longitud en el UPDATE', async () => {
    mockQuery
      .mockResolvedValueOnce([{ id_tercero: 179 }])
      .mockResolvedValueOnce([{ id_tercero: 179, latitud: '5.31814', longitud: '-75.78684' }]);

    await repo.actualizar(179, { latitud: 5.31814, longitud: -75.78684 }, 1);

    const [sql, params] = mockQuery.mock.calls[1];
    expect(sql).toContain('latitud =');
    expect(sql).toContain('longitud =');
    expect(params).toContain(5.31814);
    expect(params).toContain(-75.78684);
  });

  it('obtenerKpis usa 0% sin clientes y valores por defecto sin filas', async () => {
    mockQuery.mockResolvedValueOnce([
      { total_clientes: '0', georreferenciados_count: '0', pedidos_formalizados: '0', ventas_whatsapp: '0' },
    ]);
    const sinClientes = await repo.obtenerKpis(1);
    expect(sinClientes.total_clientes).toBe(0);
    expect(sinClientes.georreferenciados_porcentaje).toBe(0);

    mockQuery.mockResolvedValueOnce([]);
    const sinFilas = await repo.obtenerKpis(1);
    expect(sinFilas.total_clientes).toBe(0);
    expect(sinFilas.ventas_whatsapp).toBe(0);
  });
});
