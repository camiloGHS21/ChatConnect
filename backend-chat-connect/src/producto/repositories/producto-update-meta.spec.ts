import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductoUpdateRepository } from './producto-update.repository.js';
import { MetaSyncRepository } from './meta-sync.repository.js';
import type { MetaCatalogRepository } from './meta-catalog.repository.js';
import type { ProductoQueryRepository } from './producto-query.repository.js';

const producto = {
  id_producto: 42,
  codigo_interno: 'P-001',
  nombre: 'Martillo',
  precio_base: '20000',
  precio_impuesto: '25000',
};

describe('Disponibilidad enviada a Meta al editar un producto', () => {
  const query = vi.fn();
  const fetchMock = vi.fn();
  let inventario: { empresa_id: number; existencia: number; reservado: number }[];
  let repo: ProductoUpdateRepository;

  beforeEach(() => {
    vi.stubEnv('META_PERMANENT_TOKEN', 'token-ficticio');
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    fetchMock.mockReset().mockImplementation(async (_url: string, opciones?: RequestInit) =>
      new Response(
        JSON.stringify(opciones?.method === 'POST' ? { success: true } : { data: [{ id: 'META-1', retailer_id: 'P-001' }] }),
      ),
    );
    inventario = [];
    // Simula PostgreSQL: solo entrega `disponible` si la consulta lo pide a inventario.
    query.mockReset().mockImplementation(async (sql: string, params: any[]) => {
      if (sql.includes('FROM public.canal')) return [{ catalog_id: 'CAT-1' }];
      if (sql.includes('FROM public.producto_variante v')) return [];
      if (!sql.includes('AS referencia_principal')) return [producto];
      const fila: Record<string, unknown> = { ...producto, referencia_principal: 'P-001' };
      if (sql.includes('FROM public.inventario') && sql.includes('AS disponible')) {
        const unidades = inventario
          .filter((i) => i.empresa_id === params[1])
          .reduce((total, i) => total + i.existencia - i.reservado, 0);
        fila.disponible = String(Math.max(0, unidades)); // SUM llega como texto desde PostgreSQL
      }
      return [fila];
    });
    const queryRunner = {
      connect: vi.fn(),
      startTransaction: vi.fn(),
      commitTransaction: vi.fn(),
      rollbackTransaction: vi.fn(),
      release: vi.fn(),
      query: vi.fn().mockResolvedValue([]),
    };
    const dataSource = { query, createQueryRunner: () => queryRunner } as unknown as DataSource;
    const sync = new MetaSyncRepository(dataSource);
    repo = new ProductoUpdateRepository(
      dataSource,
      { sincronizarDiferencialMeta: sync.sincronizarDiferencialMeta.bind(sync) } as unknown as MetaCatalogRepository,
      { getProductoPorId: vi.fn().mockResolvedValue({ id_producto: 42 }) } as unknown as ProductoQueryRepository,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const disponibilidadEnviada = async () => {
    await repo.actualizarProducto(42, { nombre: 'Martillo' } as any, 2);
    const envio = fetchMock.mock.calls.find((llamada) => llamada[1]?.method === 'POST');
    return JSON.parse(String(envio?.[1].body)).availability;
  };

  it('envía "in stock" cuando quedan unidades sin reservar', async () => {
    inventario = [
      { empresa_id: 2, existencia: 5, reservado: 5 },
      { empresa_id: 2, existencia: 3, reservado: 1 },
    ];

    await expect(disponibilidadEnviada()).resolves.toBe('in stock');
  });

  it('envía "out of stock" cuando no hay existencias', async () => {
    await expect(disponibilidadEnviada()).resolves.toBe('out of stock');
  });

  it('envía "out of stock" cuando todo está reservado', async () => {
    inventario = [{ empresa_id: 2, existencia: 4, reservado: 4 }];

    await expect(disponibilidadEnviada()).resolves.toBe('out of stock');
  });

  it('no cuenta el inventario de otra empresa', async () => {
    inventario = [{ empresa_id: 1, existencia: 10, reservado: 0 }];

    await expect(disponibilidadEnviada()).resolves.toBe('out of stock');
  });
});
