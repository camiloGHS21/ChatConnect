import { ProductoController } from '../../src/producto/controllers/producto.controller.js';
import { ProductoRepository } from '../../src/producto/repositories/producto.repository.js';
import { RetencionRepository } from '../../src/producto/repositories/retencion.repository.js';
import { AtributoRepository } from '../../src/producto/repositories/atributo.repository.js';
import { ampliarLimiteDeProducto } from '../../src/producto/config/limite-cuerpo.js';
import { createHttpApp, mockMethods } from './http-app.js';

export async function createProductHttp() {
  const repo = mockMethods(
    'getCatalogos',
    'getSiguienteCodigo',
    'seedFerreteria',
    'crearProducto',
    'getProductos',
    'getProductoPorId',
    'actualizarProducto',
    'eliminarProducto',
    'eliminarTodosLosProductos',
    'sincronizarConMetaCatalog',
    'crearCategoria',
    'crearSubcategoria',
    'crearMarca',
    'crearImpuesto',
    'crearListaPrecio',
    'crearProveedor',
    'crearAtributo',
    'crearComponente',
    'getCatalogosConfiguracion',
    'actualizarCategoria',
    'eliminarCategoria',
    'actualizarMarca',
    'eliminarMarca',
    'actualizarListaPrecio',
    'eliminarListaPrecio',
    'actualizarImpuesto',
    'getDepartamentos',
    'crearDepartamento',
    'getCiudades',
    'crearCiudad',
    'getColeccionesMeta',
    'getProductosDeColeccionMeta',
    'crearColeccionMeta',
    'eliminarColeccionMeta',
    'sincronizarColeccionesMeta',
    'enviarColeccionWhatsApp',
    'getConversacionesChat',
    'obtenerOCrearConversacion',
    'getMensajesConversacionChat',
    'cambiarModoConversacion',
    'enviarMensajeTextoChat',
    'getCatalogoDisponibleChat',
    'enviarProductoChat',
    'enviarCategoriasChat',
    'enviarCatalogoMultiCategoria',
  );
  const retenciones = mockMethods('actualizarEstado');
  const atributos = mockMethods('editarAtributo', 'eliminarAtributo', 'editarComponente', 'eliminarComponente');
  const app = await createHttpApp(
    ProductoController,
    [
      { provide: ProductoRepository, useValue: repo },
      { provide: RetencionRepository, useValue: retenciones },
      { provide: AtributoRepository, useValue: atributos },
    ],
    { antesDeIniciar: ampliarLimiteDeProducto },
  );
  return { app, repo, retenciones, atributos };
}
