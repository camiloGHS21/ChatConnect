/** Datos de arranque que una empresa puede cargar con un clic (códigos de medida UN/ECE que usa la DIAN). */
export const TIPOS_PREDEFINIDOS = [
  { nombre: 'Mercancía para la venta', descripcion: 'Productos que se compran o fabrican para vender.' },
  { nombre: 'Materia prima', descripcion: 'Insumos para fabricar otros productos.' },
  { nombre: 'Consumo interno', descripcion: 'Artículos que usa la propia empresa.' },
  { nombre: 'Servicio sin inventario', descripcion: 'Servicios que no manejan existencias.' },
];

export const MEDIDAS_PREDEFINIDAS = [
  { codigo: '94', nombre: 'Unidad' },
  { codigo: 'PR', nombre: 'Par' },
  { codigo: 'DZN', nombre: 'Docena' },
  { codigo: 'BX', nombre: 'Caja' },
  { codigo: 'PK', nombre: 'Paquete' },
  { codigo: 'SET', nombre: 'Juego' },
  { codigo: 'KGM', nombre: 'Kilogramo' },
  { codigo: 'GRM', nombre: 'Gramo' },
  { codigo: 'LBR', nombre: 'Libra' },
  { codigo: 'LTR', nombre: 'Litro' },
  { codigo: 'MLT', nombre: 'Mililitro' },
  { codigo: 'GLL', nombre: 'Galón' },
  { codigo: 'MTR', nombre: 'Metro' },
  { codigo: 'CMT', nombre: 'Centímetro' },
  { codigo: 'MTK', nombre: 'Metro cuadrado' },
];

const opciones = (lista: string): [string, string][] =>
  lista.split(',').map((par) => par.split(':') as [string, string]);

export const ATRIBUTOS_PREDEFINIDOS = [
  { nombre: 'Talla', codigo: 'TALLA', opciones: opciones('XS:XS,S:S,M:M,L:L,XL:XL,XXL:XXL') },
  {
    nombre: 'Talla calzado',
    codigo: 'CALZ',
    opciones: opciones('35:35,36:36,37:37,38:38,39:39,40:40,41:41,42:42,43:43'),
  },
  {
    nombre: 'Color',
    codigo: 'COLOR',
    opciones: opciones('Negro:NEG,Blanco:BLA,Gris:GRI,Azul:AZU,Rojo:ROJ,Verde:VER,Amarillo:AMA,Rosado:ROS,Beige:BEI,Café:CAF'),
  },
];
