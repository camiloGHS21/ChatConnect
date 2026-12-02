import { SetMetadata } from '@nestjs/common';

export const POLITICA_ROL_KEY = 'chatconnect:politicaRol';
export const PERMITIR_ASESOR_KEY = 'chatconnect:permitirAsesor';

/** Toda la ruta (lectura y escritura) es solo para administradores. */
export const SoloAdmin = () => SetMetadata(POLITICA_ROL_KEY, 'admin');

/** El asesor puede consultar (GET), pero crear, editar o borrar es solo para administradores. */
export const SoloAdminEscritura = () => SetMetadata(POLITICA_ROL_KEY, 'admin-escritura');

/** Excepción en una ruta concreta de un controlador `SoloAdminEscritura` (p. ej. responder en el chat). */
export const PermitirAsesor = () => SetMetadata(PERMITIR_ASESOR_KEY, true);
