import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export default defineConfig({
  plugins: [tsconfigPaths()],
  // Ver vitest.config.ts: la entrada ESM de typeorm@1 deja los decoradores sin definir bajo Vitest.
  resolve: { alias: [{ find: /^typeorm$/, replacement: require.resolve('typeorm/index.js') }] },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    testTimeout: 10000,
    hookTimeout: 10000,
  },
});
