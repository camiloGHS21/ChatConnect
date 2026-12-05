import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createProductHttp } from './test-utils/product-http.js';

const imagenDe = (megas: number) => ({
  nombre: 'Tornillo',
  imagenes: [{ url: `data:image/webp;base64,${'A'.repeat(megas * 1024 * 1024)}` }],
});

describe('Productos HTTP — imágenes dentro del cuerpo', () => {
  let http: Awaited<ReturnType<typeof createProductHttp>>;
  beforeEach(async () => {
    http = await createProductHttp();
    http.repo.crearProducto.mockResolvedValue({ id: 31 });
    http.repo.actualizarProducto.mockResolvedValue({ id: 31 });
    http.repo.crearCategoria.mockResolvedValue({ id: 1 });
  });
  afterEach(async () => {
    await http?.app.close();
  });

  it.each([
    ['POST', '/productos', 201],
    ['PUT', '/productos/31', 200],
    ['PATCH', '/productos/31', 200],
  ] as const)('%s %s admite imágenes que superan 1 MB', async (method, url, estado) => {
    const response = await http.app.inject({ method, url, payload: imagenDe(3) });

    expect(response.statusCode).toBe(estado);
  });

  it('rechaza un producto que supera el límite ampliado', async () => {
    const response = await http.app.inject({ method: 'POST', url: '/productos', payload: imagenDe(16) });

    expect(response.statusCode).toBe(413);
    expect(http.repo.crearProducto).not.toHaveBeenCalled();
  });

  it('mantiene el límite normal en las demás rutas', async () => {
    const response = await http.app.inject({ method: 'POST', url: '/productos/categorias', payload: imagenDe(2) });

    expect(response.statusCode).toBe(413);
    expect(http.repo.crearCategoria).not.toHaveBeenCalled();
  });
});
