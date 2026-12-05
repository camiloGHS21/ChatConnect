import { BadRequestException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolverUrlImagenGuardada, resolverUrlPublicaImagen } from './image-upload.helper.js';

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
    expect(await resolverUrlPublicaImagen(BASE64_PNG)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retorna null para entradas vacías o nulas', async () => {
    expect(await resolverUrlPublicaImagen(undefined)).toBeNull();
    expect(await resolverUrlPublicaImagen(null)).toBeNull();
    expect(await resolverUrlPublicaImagen('   ')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('devuelve directamente una URL HTTPS pública válida', async () => {
    const url = 'https://cdn.mitienda.com/productos/martillo.png';
    expect(await resolverUrlPublicaImagen(url)).toBe(url);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no considera públicas las URLs locales o de ejemplo', async () => {
    expect(await resolverUrlPublicaImagen('http://localhost:3000/img.png')).toBeNull();
    expect(await resolverUrlPublicaImagen('https://example.com/img.png')).toBeNull();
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

  it('sube una imagen de las carpetas del frontend', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ image: { url: 'https://cdn/local.png' } }), { status: 200 }),
    );

    const result = await resolverUrlPublicaImagen('/src/assets/images/products/product-2.png');

    expect(result).toBe('https://cdn/local.png');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://freeimage.host/api/1/upload');
  });

  it.each(['package.json', '../backend-chat-connect/package.json', '.env', 'backend-chat-connect/.env.example', '/etc/hosts'])(
    'no lee ni sube archivos que no sean imágenes del frontend: %s',
    async (ruta) => {
      expect(await resolverUrlPublicaImagen(ruta)).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('retorna null si la subida no devuelve image.url', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status_code: 500 }), { status: 200 }));

    expect(await resolverUrlPublicaImagen(BASE64_PNG)).toBeNull();
  });

  it('retorna null si la subida lanza una excepción', async () => {
    fetchMock.mockRejectedValue(new Error('red caída'));

    expect(await resolverUrlPublicaImagen(BASE64_PNG)).toBeNull();
  });
});

describe('resolverUrlImagenGuardada', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('FREEIMAGE_API_KEY', '');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([BASE64_PNG, 'https://example.com/mia.png', 'http://localhost:3000/mia.png', '/uploads/no-existe.png'])(
    'conserva la imagen del usuario si no se puede publicar: %s',
    async (url) => {
      expect(await resolverUrlImagenGuardada(url)).toBe(url);
    },
  );

  it('conserva la imagen si la subida falla', async () => {
    vi.stubEnv('FREEIMAGE_API_KEY', 'clave-de-prueba');
    fetchMock.mockRejectedValue(new Error('red caída'));

    expect(await resolverUrlImagenGuardada(BASE64_PNG)).toBe(BASE64_PNG);
  });

  it('guarda la URL pública cuando la subida funciona', async () => {
    vi.stubEnv('FREEIMAGE_API_KEY', 'clave-de-prueba');
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ image: { url: 'https://cdn/x.png' } })));

    expect(await resolverUrlImagenGuardada(BASE64_PNG)).toBe('https://cdn/x.png');
  });

  it('rechaza una dirección blob: porque la imagen no llegó al servidor', async () => {
    await expect(resolverUrlImagenGuardada('blob:http://localhost:5173/abc')).rejects.toThrow(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
