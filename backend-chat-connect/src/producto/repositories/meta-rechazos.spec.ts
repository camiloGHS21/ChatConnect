import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetaSyncRepository } from './meta-sync.repository.js';
import { MetaCatalogRepository } from './meta-catalog.repository.js';
import { ProductoUpdateRepository } from './producto-update.repository.js';
import type { ProductoQueryRepository } from './producto-query.repository.js';
import { crearMetaSimulado } from '../../../test/test-utils/meta-simulado.js';

const producto = {
  id_producto: 7,
  codigo_interno: 'COD-7',
  referencia_principal: 'REF-7',
  referencia_anterior: 'REF-7',
  nombre: 'Taladro',
  precio_base: 80000,
  precio_impuesto: 95000,
  disponible: 6,
};

const variante = (id: number, sku: string) => ({
  ...producto,
  id_producto_variante: id,
  sku,
  referencia: null,
  precio: 100000,
  estado: 'activo',
  componentes: [],
  disponible: 2,
});

describe('Rechazos y artículos antiguos en Meta', () => {
  const query = vi.fn();
  const dataSource = {
    query,
    createQueryRunner: () => ({
      connect: vi.fn(),
      startTransaction: vi.fn(),
      // Al confirmar el guardado, la base pasa a tener las variantes nuevas.
      commitTransaction: vi.fn(async () => {
        variantes = despues;
      }),
      rollbackTransaction: vi.fn(),
      release: vi.fn(),
      query: vi.fn().mockResolvedValue([]),
    }),
  } as unknown as DataSource;
  let meta: ReturnType<typeof crearMetaSimulado>;
  let variantes: ReturnType<typeof variante>[];
  let despues: ReturnType<typeof variante>[];
  let deOtroProducto: string[];
  let sync: MetaSyncRepository;
  let catalogo: MetaCatalogRepository;

  const publicar = (...ids: string[]) => meta.articulos.push(...ids.map((id) => ({ id: `FB-${id}`, retailer_id: id })));
  const consultas = (fragmento: string) => query.mock.calls.filter(([sql]) => String(sql).includes(fragmento));
  const errorGuardado = () => consultas("meta_sync_status = 'error'").at(-1)?.[1];

  beforeEach(() => {
    vi.stubEnv('META_PERMANENT_TOKEN', 'token-ficticio');
    vi.stubEnv('META_BUSINESS_ID', 'negocio-ficticio');
    vi.stubEnv('META_API_VERSION', 'v21.0');
    meta = crearMetaSimulado();
    vi.stubGlobal('fetch', meta.fetch);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    variantes = [variante(1, 'TAL-110'), variante(2, 'TAL-220')];
    despues = variantes;
    deOtroProducto = [];
    query.mockReset().mockImplementation(async (sql: string) => {
      if (sql.includes('FROM public.canal')) return [{ id_canal: 1, catalog_id: 'CAT' }];
      if (sql.includes('unnest')) return deOtroProducto.map((ref) => ({ ref }));
      if (sql.includes('FROM public.producto_variante v')) return variantes;
      if (sql.includes('FROM public.producto p')) return [producto];
      if (sql.includes('FROM public.producto_imagen')) return [{ id: 1, url: 'https://img/a.jpg' }];
      return [];
    });
    sync = new MetaSyncRepository(dataSource);
    catalogo = new MetaCatalogRepository(dataSource, sync);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('publicación completa', () => {
    const completa = () => sync.sincronizarConMetaCatalog(7, 1);
    const quedaEnError = async (detalle: string) => {
      const error = `Meta rechazó la publicación. ${detalle}`;
      await expect(completa()).resolves.toMatchObject({ success: false, error });
      expect(errorGuardado()).toContain(error);
      expect(consultas("meta_sync_status = 'sincronizado'")).toHaveLength(0);
    };

    it('deja el producto en error si Meta rechaza una variante, y publica las demás', async () => {
      publicar('TAL-110', 'TAL-220');
      meta.rechazar('FB-TAL-110', 'Precio inválido');

      await quedaEnError('TAL-110: Precio inválido');
      expect(meta.envios()).toHaveProperty('FB-TAL-220');
    });

    it('deja el producto en error si Meta rechaza el grupo', async () => {
      publicar('TAL-110', 'TAL-220');
      meta.rechazar('product_groups', 'Grupo inválido', true);

      await quedaEnError('Grupo COD-7: Grupo inválido');
      expect(meta.envios()).toHaveProperty('FB-TAL-110');
    });

    it('deja el producto en error si Meta rechaza un producto simple', async () => {
      variantes = [];
      meta.rechazar('products', 'Falta la marca', true);

      await quedaEnError('REF-7: Falta la marca');
    });

    it('el lote lo cuenta como fallido', async () => {
      publicar('TAL-110', 'TAL-220');
      meta.rechazar('FB-TAL-220', 'Precio inválido');

      await expect(catalogo.sincronizarLoteConMetaCatalog([7], 1)).resolves.toEqual({
        exitosos: 0,
        fallidos: 1,
        total: 1,
      });
    });
  });

  describe('artículos antiguos al editar', () => {
    const editar = () =>
      new ProductoUpdateRepository(dataSource, catalogo, {
        getProductoPorId: vi.fn(),
      } as unknown as ProductoQueryRepository).actualizarProducto(7, { variantes: [] } as any, 1);
    const agotado = { availability: 'out of stock' };

    beforeEach(() => publicar('TAL-110', 'TAL-220', 'TAL-221'));

    it('marca agotada la variante borrada', async () => {
      despues = [variante(2, 'TAL-220')];

      await editar();

      expect(meta.envios()['FB-TAL-110']).toEqual(agotado);
      expect(meta.envios()['FB-TAL-220'].availability).toBe('in stock');
    });

    it('marca agotado el SKU anterior cuando una variante cambia de SKU', async () => {
      despues = [variante(1, 'TAL-110'), variante(2, 'TAL-221')];

      await editar();

      expect(meta.envios()['FB-TAL-220']).toEqual(agotado);
      expect(meta.envios()['FB-TAL-221'].availability).toBe('in stock');
    });

    it('no toca el artículo si esa referencia la usa otro producto', async () => {
      despues = [variante(2, 'TAL-220')];
      deOtroProducto = ['TAL-110'];

      await editar();

      expect(meta.envios()).not.toHaveProperty('FB-TAL-110');
    });

    it('conserva el aviso si no pudo marcarlo, aunque la siguiente edición salga bien', async () => {
      despues = [variante(2, 'TAL-220')];
      meta.rechazar('FB-TAL-110', 'No disponible');

      await editar();
      const [mensaje] = errorGuardado() as [string];
      expect(mensaje).toBe('Artículos antiguos sin marcar como agotados en Meta (TAL-110). TAL-110: No disponible');

      await editar();
      const limpiezas = consultas("meta_sync_status = 'sincronizado'");
      expect(limpiezas).toHaveLength(1);
      expect(mensaje.startsWith(String(limpiezas[0][1][1]).replace('%', ''))).toBe(false);
    });

    it('nombra los artículos antiguos si no puede leer el catálogo', async () => {
      despues = [variante(2, 'TAL-220')];
      meta.rechazar('products', 'Token vencido');

      await editar();

      expect(errorGuardado()).toEqual([
        'Artículos antiguos sin marcar como agotados en Meta (TAL-110). Token vencido',
        7,
      ]);
    });
  });
});
