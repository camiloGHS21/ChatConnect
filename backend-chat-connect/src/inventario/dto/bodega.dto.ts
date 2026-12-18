export class CrearBodegaDto {
  nombre!: string;
  codigo?: string;
  descripcion?: string;
  es_principal?: boolean;
}

export class ActualizarBodegaDto {
  nombre?: string;
  codigo?: string;
  descripcion?: string;
  es_principal?: boolean;
  estado?: 'activo' | 'inactivo';
}
