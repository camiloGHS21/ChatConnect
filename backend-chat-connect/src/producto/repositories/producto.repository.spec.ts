import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductoRepository } from './producto.repository.js';

/**
 * ProductoRepository es una fachada: delega cada operación en un repositorio
 * especializado. Estos tests verifican el enrutamiento, el valor por defecto de
 * `empresaId` y que el helper real de imágenes queda expuesto correctamente.
 */
describe('ProductoRepository', () => {
  const catalogoRepo = {
    getCatalogos: vi.fn(),
    crearCategoria: vi.fn(),
    crearSubcategoria: vi.fn(),
    crearMarca: vi.fn(),
    crearImpuesto: vi.fn(),
    crearListaPrecio: vi.fn(),
    actualizarCategoria: vi.fn(),
    actualizarMarca: vi.fn(),
    actualizarListaPrecio: vi.fn(),
    actualizarImpuesto: vi.fn(),
    eliminarCategoria: vi.fn(),
    eliminarMarca: vi.fn(),
    eliminarListaPrecio: vi.fn(),
  };
  const catalogoConfigRepo = {
    asegurarConfiguracionDianPorDefecto: vi.fn(),
    getCatalogosConfiguracion: vi.fn(),
  };
  const geografiaProveedorRepo = {
    getDepartamentos: vi.fn(),
    getCiudades: vi.fn(),
    crearDepartamento: vi.fn(),
    crearCiudad: vi.fn(),
    crearProveedor: vi.fn(),
    crearAtributo: vi.fn(),
    crearComponente: vi.fn(),
  };
  const productoQueryRepo = {
    getSiguienteCodigo: vi.fn(),
    getProductos: vi.fn(),
    getProductoPorId: vi.fn(),
  };
  const productoCreateRepo = { crearProducto: vi.fn() };
  const productoUpdateRepo = { actualizarProducto: vi.fn() };
  const productoDeleteRepo = {
    eliminarProducto: vi.fn(),
    eliminarTodosLosProductos: vi.fn(),
    seedFerreteria: vi.fn(),
  };
  const metaCatalogRepo = {
    sincronizarConMetaCatalog: vi.fn(),
    sincronizarLoteConMetaCatalog: vi.fn(),
  };
  const metaColeccionRepo = {
    getColeccionesMeta: vi.fn(),
    getProductosDeColeccionMeta: vi.fn(),
    crearColeccionMeta: vi.fn(),
    eliminarColeccionMeta: vi.fn(),
    sincronizarColeccionesMeta: vi.fn(),
  };
  const chatWhatsappRepo = {
    verificarVentanaServicio24h: vi.fn(),
    getConversacionesChat: vi.fn(),
    obtenerOCrearConversacion: vi.fn(),
    getCatalogoDisponibleChat: vi.fn(),
    getMensajesConversacionChat: vi.fn(),
    cambiarModoConversacion: vi.fn(),
    enviarMensajeTextoChat: vi.fn(),
  };
  const chatCatalogoRepo = {
    enviarProductoChat: vi.fn(),
    enviarCategoriasChat: vi.fn(),
    enviarCatalogoMultiCategoria: vi.fn(),
    enviarColeccionWhatsApp: vi.fn(),
  };

  let repo: ProductoRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new ProductoRepository(
      catalogoRepo as any,
      catalogoConfigRepo as any,
      geografiaProveedorRepo as any,
      productoQueryRepo as any,
      productoCreateRepo as any,
      productoUpdateRepo as any,
      productoDeleteRepo as any,
      metaCatalogRepo as any,
      metaColeccionRepo as any,
      chatWhatsappRepo as any,
      chatCatalogoRepo as any,
    );
  });

  it('asegurarConfiguracionDianPorDefecto delega con empresa por defecto 1', async () => {
    catalogoConfigRepo.asegurarConfiguracionDianPorDefecto.mockResolvedValue(undefined);

    await repo.asegurarConfiguracionDianPorDefecto();

    expect(catalogoConfigRepo.asegurarConfiguracionDianPorDefecto).toHaveBeenCalledWith(1);
  });

  it('getCatalogos y getSiguienteCodigo delegan a sus repositorios', async () => {
    catalogoRepo.getCatalogos.mockResolvedValue({ categorias: [] });
    productoQueryRepo.getSiguienteCodigo.mockResolvedValue({ codigo: 'P-001' });

    await expect(repo.getCatalogos()).resolves.toEqual({ categorias: [] });
    await expect(repo.getSiguienteCodigo()).resolves.toEqual({ codigo: 'P-001' });

    expect(catalogoRepo.getCatalogos).toHaveBeenCalledWith(1);
    expect(productoQueryRepo.getSiguienteCodigo).toHaveBeenCalledWith(1);
  });

  it('crearProducto y actualizarProducto delegan a los repositorios CRUD', async () => {
    productoCreateRepo.crearProducto.mockResolvedValue({ success: true });
    productoUpdateRepo.actualizarProducto.mockResolvedValue({ id: 9 });

    await expect(repo.crearProducto({ nombre: 'Taladro' })).resolves.toEqual({ success: true });
    await expect(repo.actualizarProducto(9, { nombre: 'Nuevo' })).resolves.toEqual({ id: 9 });

    expect(productoCreateRepo.crearProducto).toHaveBeenCalledWith({ nombre: 'Taladro' }, 1);
    expect(productoUpdateRepo.actualizarProducto).toHaveBeenCalledWith(9, { nombre: 'Nuevo' }, 1);
  });

  it('las operaciones de eliminación y seed delegan a productoDeleteRepo', async () => {
    productoDeleteRepo.eliminarProducto.mockResolvedValue({ ok: true });
    productoDeleteRepo.eliminarTodosLosProductos.mockResolvedValue({ borrados: 3 });
    productoDeleteRepo.seedFerreteria.mockResolvedValue({ sembrados: 10 });

    await repo.eliminarProducto(5);
    await repo.eliminarTodosLosProductos();
    await repo.seedFerreteria();

    expect(productoDeleteRepo.eliminarProducto).toHaveBeenCalledWith(5, 1);
    expect(productoDeleteRepo.eliminarTodosLosProductos).toHaveBeenCalledWith(1);
    expect(productoDeleteRepo.seedFerreteria).toHaveBeenCalledWith(1);
  });

  it('la sincronización con Meta Catalog delega a metaCatalogRepo', async () => {
    metaCatalogRepo.sincronizarConMetaCatalog.mockResolvedValue({ success: true });
    metaCatalogRepo.sincronizarLoteConMetaCatalog.mockResolvedValue([{ success: true }]);
    const cached = { catalogId: 'c1' };

    await repo.sincronizarConMetaCatalog(7, 2, cached);
    await repo.sincronizarLoteConMetaCatalog([7, 8], 2);

    expect(metaCatalogRepo.sincronizarConMetaCatalog).toHaveBeenCalledWith(7, 2, cached);
    expect(metaCatalogRepo.sincronizarLoteConMetaCatalog).toHaveBeenCalledWith([7, 8], 2);
  });

  it('las operaciones de colecciones Meta delegan a metaColeccionRepo', async () => {
    metaColeccionRepo.getColeccionesMeta.mockResolvedValue([{ id: 'set-1' }]);
    metaColeccionRepo.crearColeccionMeta.mockResolvedValue({ id: 'set-2' });

    await expect(repo.getColeccionesMeta()).resolves.toEqual([{ id: 'set-1' }]);
    await repo.crearColeccionMeta({ name: 'Ofertas', tipo: 'categoria' });
    await repo.eliminarColeccionMeta('set-1');
    await repo.sincronizarColeccionesMeta();

    expect(metaColeccionRepo.getColeccionesMeta).toHaveBeenCalledWith(1);
    expect(metaColeccionRepo.crearColeccionMeta).toHaveBeenCalledWith({ name: 'Ofertas', tipo: 'categoria' }, 1);
    expect(metaColeccionRepo.eliminarColeccionMeta).toHaveBeenCalledWith('set-1', 1);
    expect(metaColeccionRepo.sincronizarColeccionesMeta).toHaveBeenCalledWith(1);
  });

  it('las operaciones de chat delegan a chatWhatsappRepo', async () => {
    chatWhatsappRepo.enviarMensajeTextoChat.mockResolvedValue({ id: 1 });

    await repo.verificarVentanaServicio24h(4);
    await expect(repo.enviarMensajeTextoChat(4, 'Hola')).resolves.toEqual({ id: 1 });
    await repo.cambiarModoConversacion(4, 'humano');

    expect(chatWhatsappRepo.verificarVentanaServicio24h).toHaveBeenCalledWith(4, 1);
    expect(chatWhatsappRepo.enviarMensajeTextoChat).toHaveBeenCalledWith(4, 'Hola', 1);
    expect(chatWhatsappRepo.cambiarModoConversacion).toHaveBeenCalledWith(4, 'humano', 1);
  });

  it('el envío de catálogos por chat delega a chatCatalogoRepo', async () => {
    chatCatalogoRepo.enviarColeccionWhatsApp.mockResolvedValue({ ok: true });

    await repo.enviarProductoChat(4, { codigo_interno: 'P-1' });
    await repo.enviarCatalogoMultiCategoria(4);
    await expect(repo.enviarColeccionWhatsApp({ nombreColeccion: 'X' } as any)).resolves.toEqual({ ok: true });

    expect(chatCatalogoRepo.enviarProductoChat).toHaveBeenCalledWith(4, { codigo_interno: 'P-1' }, 1);
    expect(chatCatalogoRepo.enviarCatalogoMultiCategoria).toHaveBeenCalledWith(4, 1);
    expect(chatCatalogoRepo.enviarColeccionWhatsApp).toHaveBeenCalledWith({ nombreColeccion: 'X' }, 1);
  });

  it('geografía y proveedores delegan a geografiaProveedorRepo', async () => {
    geografiaProveedorRepo.getDepartamentos.mockResolvedValue([{ id: 1 }]);
    geografiaProveedorRepo.crearProveedor.mockResolvedValue({ id: 2 });

    await expect(repo.getDepartamentos()).resolves.toEqual([{ id: 1 }]);
    await repo.getCiudades(5);
    await expect(repo.crearProveedor({ nombre: 'ACME' })).resolves.toEqual({ id: 2 });

    expect(geografiaProveedorRepo.getCiudades).toHaveBeenCalledWith(5);
    expect(geografiaProveedorRepo.crearProveedor).toHaveBeenCalledWith({ nombre: 'ACME' }, 1);
  });

  describe('resolverUrlPublicaImagen', () => {
    beforeEach(() => {
      vi.stubGlobal('fetch', vi.fn());
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('devuelve las URLs públicas válidas tal cual', async () => {
      await expect(repo.resolverUrlPublicaImagen('https://cdn.mysite.com/foto.jpg'))
        .resolves.toBe('https://cdn.mysite.com/foto.jpg');
    });

    it('devuelve la imagen por defecto cuando la URL está vacía o es nula', async () => {
      await expect(repo.resolverUrlPublicaImagen('')).resolves.toBe('https://iili.io/nYj72us.jpg');
      await expect(repo.resolverUrlPublicaImagen(null)).resolves.toBe('https://iili.io/nYj72us.jpg');
      await expect(repo.resolverUrlPublicaImagen(undefined)).resolves.toBe('https://iili.io/nYj72us.jpg');
    });
  });
});
