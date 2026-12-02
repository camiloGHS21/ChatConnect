import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`.
  plugins: [tsconfigPaths()],
  // typeorm@1 expone sus decoradores vacíos al cargarse por index.mjs bajo Vitest; su entrada CommonJS sí los trae.
  resolve: { alias: [{ find: /^typeorm$/, replacement: require.resolve('typeorm/index.js') }] },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      include: ['src/**/*.ts'],
      // Exclude declarative wiring/data only; keep controllers, guards, repositories,
      // helpers and database/seed logic, including files never imported by tests.
      exclude: [
        'src/**/*.spec.ts',
        'src/**/*.e2e-spec.ts',
        'src/**/dto/**',
        'src/**/models/**',
        'src/**/*.module.ts',
      ],
    },
  },
});
