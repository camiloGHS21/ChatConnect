import { readdir, readFile, writeFile } from 'node:fs/promises';

// Solo descarga nombres públicos de iconos; no consulta APIs comerciales ni usa credenciales.
const groups = new Map();
async function scan(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await scan(path);
    else if (/\.(jsx?|tsx?)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      const source = await readFile(path, 'utf8');
      for (const [, prefix, name] of source.matchAll(/['"`]([a-z][a-z0-9-]*):([a-z][a-z0-9-]*)['"`]/g)) {
        if (!groups.has(prefix)) groups.set(prefix, new Set());
        groups.get(prefix).add(name);
      }
    }
  }
}
await scan('src');
const icons = {};
await Promise.all([...groups].map(async ([prefix, names]) => {
  const url = new URL(`https://api.iconify.design/${prefix}.json`);
  url.searchParams.set('icons', [...names].sort().join(','));
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Iconify ${prefix}: HTTP ${response.status}`);
  icons[prefix] = await response.json();
}));
await writeFile('e2e/fixtures/iconify.json', `${JSON.stringify(icons)}\n`);
console.log(`Iconos cacheados: ${Object.keys(icons).length} colecciones. Las pruebas usarán esta copia local.`);
