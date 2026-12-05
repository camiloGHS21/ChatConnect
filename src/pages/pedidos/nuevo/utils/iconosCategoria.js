import { normalizar } from './ventaCalculo.js';

const REGLAS = [
  [/herramient.*electr|taladro/, 'mdi:power-plug-outline'],
  [/herramient/, 'mdi:hammer-wrench'],
  [/construc|material.*obra|cemento/, 'mdi:wall'],
  [/plomer|griferia|tuber/, 'mdi:water-pump'],
  [/electric|ilumina/, 'mdi:lightbulb-on-outline'],
  [/pintura|acabado/, 'mdi:format-paint'],
  [/tornill|fijacion/, 'mdi:screw-lag'],
  [/cerraj|segurid/, 'mdi:shield-lock-outline'],
  [/bebida|jugo|gaseosa/, 'mdi:cup-outline'],
  [/panader|pan\b|reposter/, 'mdi:baguette'],
  [/lacteo|leche|queso/, 'mdi:cheese'],
  [/fruta|verdura/, 'mdi:food-apple-outline'],
  [/snack|galleta|dulce/, 'mdi:cookie-outline'],
  [/aseo|limpieza/, 'mdi:spray-bottle'],
  [/cafe/, 'mdi:coffee-outline'],
  [/ropa|moda|calzado/, 'mdi:tshirt-crew-outline'],
  [/tecnolog|comput|celular/, 'mdi:laptop'],
];

/** Ícono de la categoría: el guardado en la base de datos o uno deducido de su nombre. */
export function iconoCategoria(categoria) {
  if (/^[a-z0-9-]+:[a-z0-9-]+$/.test(categoria?.icono || '')) return categoria.icono;
  const nombre = normalizar(categoria?.nombre);
  return REGLAS.find(([regla]) => regla.test(nombre))?.[1] || 'mdi:package-variant-closed';
}
