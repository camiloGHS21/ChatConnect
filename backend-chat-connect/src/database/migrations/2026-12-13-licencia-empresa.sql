-- Vencimiento de la licencia de cada empresa. El backend la crea sola al arrancar con licencias activas.
CREATE TABLE IF NOT EXISTS public.licencia_empresa (
    empresa_id bigint PRIMARY KEY REFERENCES public.empresa (id_empresa) ON DELETE CASCADE,
    vence_en   timestamptz NOT NULL,
    codigo_id  varchar(40),
    updated_at timestamptz NOT NULL DEFAULT now()
);
