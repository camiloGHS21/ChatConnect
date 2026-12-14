/**
 * La misma tabla de `database/migrations/2026-12-13-licencia-empresa.sql`, dentro del código: el build
 * no copia los `.sql` a `dist`, y el backend la necesita al arrancar.
 */
export const CREAR_TABLA_LICENCIA = `
CREATE TABLE IF NOT EXISTS public.licencia_empresa (
  empresa_id bigint PRIMARY KEY REFERENCES public.empresa (id_empresa) ON DELETE CASCADE,
  vence_en timestamptz NOT NULL,
  codigo_id varchar(40),
  updated_at timestamptz NOT NULL DEFAULT now()
)`;
