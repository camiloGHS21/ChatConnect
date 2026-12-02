import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolverUrlPublicaImagen } from './image-upload.helper.js';

const DEFAULT_URL = 'https://iili.io/nYj72us.jpg';
const BASE64_PNG = 'data:image/png;base64,aGVsbG8=';

describe('resolverUrlPublicaImagen', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('FREEIMAGE_API_KEY', 'clave-de-prueba');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('no sube nada si FREEIMAGE_API_KEY no está definida (SEC-03)', async () => {
    vi.stubEnv('FREEIMAGE_API_KEY', '');
    expect(await resolverUrlPublicaImagen(BASE64_PNG)).toBe(DEFAULT_URL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retorna la URL por defecto para entradas vacías o nulas', async () => {
    expect(await resolverUrlPublicaImagen(undefined)).toBe(DEFAULT_URL);
    expect(await resolverUrlPublicaImagen(null)).toBe(DEFAULT_URL);
    expect(await resolverUrlPublicaImagen('   ')).toBe(DEFAULT_URL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('devuelve directamente una URL HTTPS pública válida', async () => {
    const url = 'https://cdn.mitienda.com/productos/martillo.png';
    expect(await resolverUrlPublicaImagen(url)).toBe(url);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('descarta URLs locales o de ejemplo y usa el fallback', async () => {
    expect(await resolverUrlPublicaImagen('http://localhost:3000/img.png')).toBe(DEFAULT_URL);
    expect(await resolverUrlPublicaImagen('https://example.com/img.png')).toBe(DEFAULT_URL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sube una imagen base64 al CDN y retorna la URL permanente', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ image: { url: 'https://cdn/x.png' } }), { status: 200 }),
    );

    const result = await resolverUrlPublicaImagen(BASE64_PNG);

    expect(result).toBe('https://cdn/x.png');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://freeimage.host/api/1/upload');
    expect(options.method).toBe('POST');
    const form = options.body as FormData;
    // La clave sale de FREEIMAGE_API_KEY, no del código (SEC-03).
    expect(form.get('key')).toBe('clave-de-prueba');
    expect(form.get('action')).toBe('upload');
    expect(form.get('format')).toBe('json');
    expect(form.get('source')).toBeTruthy();
  });

  it('sube una imagen desde una ruta local existente', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ image: { url: 'https://cdn/local.png' } }), { status: 200 }),
    );

    const result = await resolverUrlPublicaImagen('package.json');

    expect(result).toBe('https://cdn/local.png');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://freeimage.host/api/1/upload');
  });

  it('retorna el fallback si la subida no devuelve image.url', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ status_code: 500 }), { status: 200 }),
    );

    expect(await resolverUrlPublicaImagen(BASE64_PNG)).toBe(DEFAULT_URL);
  });

  it('retorna el fallback si la subida lanza una excepción', async () => {
    fetchMock.mockRejectedValue(new Error('red caída'));

    expect(await resolverUrlPublicaImagen(BASE64_PNG)).toBe(DEFAULT_URL);
  });
});
