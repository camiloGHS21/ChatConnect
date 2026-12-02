// Uso: node render-pdf.mjs <carpeta fuentes> <carpeta salida> <archivo.html:Título pie>...
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const [src, out, ...docs] = process.argv.slice(2);
const browser = await chromium.launch();
for (const spec of docs) {
  const [file, pie] = spec.split(':');
  const page = await browser.newPage();
  await page.goto(pathToFileURL(path.join(src, file)).href, { waitUntil: 'networkidle' });
  const pdf = path.join(out, file.replace(/\.html$/, '.pdf'));
  await page.pdf({
    path: pdf,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-family:Helvetica,Arial,sans-serif;font-size:7.5pt;color:#5b6475;padding:0 18mm;display:flex;justify-content:space-between;">
      <span>ChatConnect · ${pie}</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
  });
  console.log('PDF:', pdf);
  await page.close();
}
await browser.close();
