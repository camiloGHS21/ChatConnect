import { BadRequestException, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

const logger = new Logger('ImageUploadHelper');

const TIPOS_POR_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/** Direcciones HTTP que Meta puede descargar: ni locales, ni de ejemplo, ni de relleno. */
const esUrlPublica = (url: string) =>
  /^https?:\/\//i.test(url) &&
  !['localhost', '127.0.0.1', 'example.com', 'photo-1581235720704', 'photo-1533473359331'].some((t) => url.includes(t));

/** Solo se leen imágenes de las carpetas del frontend: la ruta viene del cliente. */
function leerImagenDelProyecto(ruta: string) {
  const limpia = ruta.replace(/^\//, '');
  const raiz = path.resolve(process.cwd(), '..');
  const permitidas = [path.join(raiz, 'src', 'assets'), path.join(raiz, 'public')];
  const candidatas = [
    path.resolve(raiz, limpia),
    path.resolve(raiz, 'public', limpia),
    path.resolve(raiz, 'src', 'assets', 'images', 'products', path.basename(limpia)),
  ];
  const archivo = candidatas.find(
    (p) => TIPOS_POR_EXTENSION[path.extname(p).toLowerCase()] && permitidas.some((c) => p.startsWith(c + path.sep)) && fs.existsSync(p),
  );
  if (!archivo) return null;
  return {
    contenido: fs.readFileSync(archivo),
    nombre: path.basename(archivo),
    tipo: TIPOS_POR_EXTENSION[path.extname(archivo).toLowerCase()],
  };
}

function leerImagenBase64(url: string) {
  const [cabecera, datos] = url.split(',');
  if (!datos) return null;
  const tipo = cabecera.match(/:(.*?);/)?.[1] || 'image/png';
  return { contenido: Buffer.from(datos, 'base64'), nombre: `upload_${Date.now()}.${tipo.split('/')[1] || 'png'}`, tipo };
}

async function subirAlCdn(origen: string): Promise<string | null> {
  try {
    const imagen = origen.startsWith('data:image/') ? leerImagenBase64(origen) : leerImagenDelProyecto(origen);
    if (!imagen) return null;

    // La clave del CDN solo se lee del entorno (SEC-03): sin ella no se sube nada.
    const apiKey = process.env.FREEIMAGE_API_KEY?.trim();
    if (!apiKey) {
      logger.warn('[MetaImages] FREEIMAGE_API_KEY no está definida; la imagen no se sube a un servidor público.');
      return null;
    }

    const form = new FormData();
    form.append('key', apiKey);
    form.append('action', 'upload');
    form.append('format', 'json');
    form.append('source', new Blob([imagen.contenido as any], { type: imagen.tipo }), imagen.nombre);

    const uploadRes = await fetch('https://freeimage.host/api/1/upload', { method: 'POST', body: form });
    const uploadData: any = await uploadRes.json();
    if (uploadData?.image?.url) {
      logger.log(`✓ [MetaImages] Imagen local "${imagen.nombre}" subida a CDN permanente: ${uploadData.image.url}`);
      return uploadData.image.url;
    }
    logger.warn('[MetaImages] El servidor de imágenes no devolvió una dirección.');
  } catch (err: any) {
    logger.warn(`[MetaCatalog] Advertencia resolviendo URL de imagen pública: ${err.message}`);
  }
  return null;
}

/** URL que se le puede enviar a Meta, o null si la imagen no se puede publicar. */
export async function resolverUrlPublicaImagen(urlOPath?: string | null): Promise<string | null> {
  const url = urlOPath?.trim();
  if (!url) return null;
  return esUrlPublica(url) ? url : subirAlCdn(url);
}

/**
 * URL que se guarda en la base: la pública si se consigue y, si no, la misma que puso el usuario.
 * Nunca se sustituye por otra imagen.
 */
export async function resolverUrlImagenGuardada(urlOPath: string): Promise<string> {
  const url = urlOPath.trim();
  // Una dirección blob: solo existe en el navegador que la creó; guardarla perdería la imagen.
  if (url.startsWith('blob:')) {
    throw new BadRequestException('Una imagen no se envió completa. Quítala y vuelve a agregarla.');
  }
  return (await resolverUrlPublicaImagen(url)) ?? url;
}
