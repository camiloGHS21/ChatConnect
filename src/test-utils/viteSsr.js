import { createServer } from 'vite';

/**
 * Crea un servidor Vite en modo SSR para cargar módulos del proyecto en los
 * tests de `node:test`. Resuelve el alias `@`, transforma JSX y reutiliza la
 * configuración real (`vite.config.js`), sin necesidad de dependencias extra.
 *
 * El watcher y el pre-bundling se desactivan para que el proceso de test
 * pueda terminar sin dejar handles abiertos.
 */
export const createSsrLoader = async () => {
  const server = await createServer({
    server: { middlewareMode: true, watch: null, hmr: false },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  return {
    load: (path) => server.ssrLoadModule(path),
    close: () => server.close(),
  };
};
