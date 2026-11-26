import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createApi } from './mocks.js';
import { session } from './data.js';

export { expect };
const origin = 'http://127.0.0.1:4179';
const apiOrigin = 'http://127.0.0.1:4318';
const avatar = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="20" fill="#dbeafe"/><text x="20" y="26" text-anchor="middle" font-size="16" fill="#1e40af">QA</text></svg>';
const cors = {
  'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type,authorization,x-csrf-token',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
};

export const test = base.extend({
  app: [async ({ page }, use, testInfo) => {
    const requests = [], errors = [], unhandled = [], overrides = new Map();
    const api = createApi();
    const iconSets = JSON.parse(await readFile(new URL('./iconify.json', import.meta.url), 'utf8'));
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-11-10T14:00:00Z'));
    // Toda petición comercial queda interceptada; un endpoint no previsto falla explícitamente.
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === apiOrigin) {
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        let body;
        try { body = request.postDataJSON(); } catch { body = request.postData(); }
        const method = request.method(), path = url.pathname;
        requests.push({ method, path, body, headers: request.headers() });
        const response = overrides.get(`${method} ${path}`) || api(method, path, body);
        if (!response) unhandled.push(`${method} ${path}`);
        return route.fulfill({
          status: response ? (response.status ?? 200) : 501, headers: cors, contentType: 'application/json',
          body: JSON.stringify(response?.body ?? { message: `Endpoint no simulado: ${method} ${path}` }),
        });
      }
      if (url.hostname.includes('iconify')) {
        const prefix = url.pathname.split('/').pop().replace('.json', '');
        if (!iconSets[prefix]) unhandled.push(`Iconos sin cache: ${prefix}`);
        return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify(iconSets[prefix] || { prefix, icons: {}, not_found: (url.searchParams.get('icons') || '').split(',') }) });
      }
      if (url.pathname === '/images/qa-avatar.svg' || /dicebear|ui-avatars/.test(url.hostname)
        || (url.origin !== origin && request.resourceType() === 'image')) {
        return route.fulfill({ contentType: 'image/svg+xml', body: avatar });
      }
      if (url.origin === origin) return route.continue();
      // Fuentes, mapas, analytics y otras integraciones quedan sin acceso externo.
      return route.abort('blockedbyclient');
    });
    const app = {
      requests, errors, unhandled, overrides,
      async loginSession() {
        await page.addInitScript(value => localStorage.setItem('_REBACK_AUTH_KEY_', JSON.stringify(value)), session);
      },
    };
    await use(app);
    await testInfo.attach('peticiones-api.json', { body: JSON.stringify(requests, null, 2), contentType: 'application/json' });
    expect.soft(unhandled, 'No debe haber endpoints o iconos sin fixture').toEqual([]);
    expect.soft(errors, 'La página no debe lanzar errores JavaScript').toEqual([]);
  }, { auto: true }],
});
