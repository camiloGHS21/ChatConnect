import { describe, beforeEach, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { EmpresaLimpiezaRepository } from './empresa-limpieza.repository.js';

describe('EmpresaLimpiezaRepository', () => {
  let repo: EmpresaLimpiezaRepository;
  let qr: {
    connect: any;
    query: any;
    release: any;
    startTransaction: any;
    commitTransaction: any;
    rollbackTransaction: any;
  };
  let qrQuery: any;
  let mockDataSource: DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    qrQuery = vi.fn();
    qr = {
      connect: vi.fn().mockResolvedValue(undefined),
      query: qrQuery,
      release: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
    };
    mockDataSource = { createQueryRunner: vi.fn(() => qr) } as unknown as DataSource;
    repo = new EmpresaLimpiezaRepository(mockDataSource);
  });

  it('getResumenDatos mapea los conteos por módulo y libera el query runner', async () => {
    qrQuery
      .mockResolvedValueOnce([{ count: 10 }])
      .mockResolvedValueOnce([{ count: 4 }])
      .mockResolvedValueOnce([{ count: 2 }])
      .mockResolvedValueOnce([{ count: 7 }])
      .mockResolvedValueOnce([{ count: 3 }])
      .mockResolvedValueOnce([{ count: 1 }])
      .mockResolvedValueOnce([{ count: 8 }])
      .mockResolvedValueOnce([{ count: 5 }])
      .mockResolvedValueOnce([{ count: 6 }]);

    const res = await repo.getResumenDatos(2);

    expect(res).toEqual({
      empresa_id: 2,
      mensajes: 10,
      conversaciones: 4,
      procesamientos_ia: 2,
      clientes: 7,
      pedidos: 3,
      carritos: 1,
      productos: 8,
      categorias: 5,
      marcas: 6,
    });
    expect(mockDataSource.createQueryRunner).toHaveBeenCalledTimes(1);
    expect(qr.connect).toHaveBeenCalled();
    expect(qr.release).toHaveBeenCalled();
    expect(qrQuery.mock.calls[0][1]).toEqual([2]);
    expect(String(qrQuery.mock.calls[3][0])).toContain("tipo_tercero IN ('cliente','ambos')");
  });

  it('getResumenDatos devuelve 0 cuando las consultas no traen filas', async () => {
    qrQuery.mockResolvedValue([]);

    const res = await repo.getResumenDatos(1);

    expect(res.mensajes).toBe(0);
    expect(res.clientes).toBe(0);
    expect(res.productos).toBe(0);
    expect(qr.release).toHaveBeenCalled();
  });

  it('purgarDatos exige la palabra de confirmación ELIMINAR', async () => {
    await expect(repo.purgarDatos({ confirmacion: 'borrar todo' }, 1)).rejects.toThrow(
      BadRequestException,
    );
    await expect(repo.purgarDatos({ confirmacion: '' }, 1)).rejects.toThrow(BadRequestException);
    expect(mockDataSource.createQueryRunner).not.toHaveBeenCalled();
  });

  it('purgarDatos acepta la confirmación con espacios y mayúsculas normalizadas', async () => {
    qrQuery.mockResolvedValue([[], 0]);
    const res = await repo.purgarDatos({ confirmacion: '  eliminar  ', eliminarMensajesIa: true }, 1);
    expect(res.success).toBe(true);
    expect(qr.commitTransaction).toHaveBeenCalled();
  });

  it('purgarDatos con eliminarTodo borra todos los módulos y construye el reporte', async () => {
    qrQuery.mockResolvedValue([[], 4]);

    const res = await repo.purgarDatos({ confirmacion: 'ELIMINAR', eliminarTodo: true }, 2);

    expect(qr.startTransaction).toHaveBeenCalled();
    expect(qr.commitTransaction).toHaveBeenCalled();
    expect(qr.rollbackTransaction).not.toHaveBeenCalled();
    expect(qr.release).toHaveBeenCalled();
    expect(res.success).toBe(true);
    expect(res.empresa_id).toBe(2);
    expect(res.reporte.pedidos).toBe(4);
    expect(res.reporte.carritos).toBe(4);
    expect(res.reporte.mensajes).toBe(4);
    expect(res.reporte.productos).toBe(4);
    expect(res.reporte.clientes).toBe(4);
    expect(res.reporte.categorias).toBe(4);
    expect(res.reporte.marcas).toBe(4);
    // borrado total -> los clientes se eliminan sin filtrar por tipo_tercero
    const clientesCall = qrQuery.mock.calls.find((c: any) => String(c[0]).includes('DELETE FROM public.tercero'));
    expect(String(clientesCall![0])).not.toContain('tipo_tercero');
  });

  it('purgarDatos selectivo de mensajes solo toca los módulos de IA', async () => {
    qrQuery.mockResolvedValue([[], 3]);

    const res = await repo.purgarDatos({ confirmacion: 'ELIMINAR', eliminarMensajesIa: true }, 1);

    const sqls = qrQuery.mock.calls.map((c: any) => String(c[0]));
    expect(sqls.some((s: string) => s.includes('procesamiento_ia'))).toBe(true);
    expect(sqls.some((s: string) => s.includes('DELETE FROM public.mensaje'))).toBe(true);
    expect(sqls.some((s: string) => s.includes('conversacion'))).toBe(true);
    expect(sqls.some((s: string) => s.includes('public.pedido'))).toBe(false);
    expect(res.reporte.mensajes).toBe(3);
    expect(res.reporte.conversaciones).toBe(3);
    expect(res.reporte.procesamientos_ia).toBe(3);
    expect(res.reporte.pedidos).toBeUndefined();
  });

  it('purgarDatos selectivo de clientes filtra por tipo_tercero cliente/ambos', async () => {
    qrQuery.mockResolvedValue([[], 6]);

    await repo.purgarDatos({ confirmacion: 'ELIMINAR', eliminarClientes: true }, 1);

    const clientesCall = qrQuery.mock.calls.find((c: any) => String(c[0]).includes('DELETE FROM public.tercero'));
    expect(String(clientesCall![0])).toContain("tipo_tercero IN ('cliente', 'ambos')");
  });

  it('purgarDatos de productos reinicia el consecutivo de la secuencia', async () => {
    qrQuery.mockResolvedValue([[], 5]);

    const res = await repo.purgarDatos({ confirmacion: 'ELIMINAR', eliminarProductos: true }, 1);

    const sqls = qrQuery.mock.calls.map((c: any) => String(c[0]));
    expect(sqls.some((s: string) => s.includes('UPDATE public.secuencia'))).toBe(true);
    expect(res.reporte.productos).toBe(5);
  });

  it('purgarDatos hace rollback y propaga el error si falla una consulta', async () => {
    qrQuery
      .mockResolvedValueOnce([[], 0])
      .mockRejectedValueOnce(new Error('fallo de FK'));

    await expect(
      repo.purgarDatos({ confirmacion: 'ELIMINAR', eliminarMensajesIa: true }, 1),
    ).rejects.toThrow('fallo de FK');

    expect(qr.rollbackTransaction).toHaveBeenCalled();
    expect(qr.commitTransaction).not.toHaveBeenCalled();
    expect(qr.release).toHaveBeenCalled();
  });
});
