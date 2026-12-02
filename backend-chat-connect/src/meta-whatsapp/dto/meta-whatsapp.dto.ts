/**
 * DTOs para la conexión y verificación de números de WhatsApp Business en Meta.
 */
export class EmbeddedSignupDto {
  /** Código OAuth devuelto por Facebook Login for Business (Embedded Signup) */
  code?: string;

  /** Phone Number ID devuelto por WA_EMBEDDED_SIGNUP o ingresado manualmente */
  phone_number_id?: string;

  /** WhatsApp Business Account ID (WABA ID) */
  waba_id?: string;

  /** Meta Business Portfolio / Business Account ID (opcional) */
  business_account_id?: string;

  /** Número de teléfono en formato internacional (ej. +573001234567) */
  phone_number?: string;

  /** Token de acceso permanente o de sistema si se vincula manualmente */
  access_token?: string;

  /** PIN de 6 dígitos para registrar el número en Cloud API (opcional en este paso) */
  pin?: string;
}

export class RequestVerificationCodeDto {
  /** Método de entrega del código de verificación de Meta */
  code_method: 'SMS' | 'VOICE';

  /** Idioma del mensaje o llamada (por defecto 'es') */
  language?: string;
}

export class VerifyCodeDto {
  /** Código OTP de 6 dígitos recibido por SMS o llamada */
  code: string;
}

export class RegisterNumberDto {
  /** PIN de 6 dígitos para la verificación en dos pasos de WhatsApp Cloud API */
  pin: string;
}

export class SendTestMessageDto {
  /** Número de destino con código de país (ej. 573001234567) */
  to: string;

  /** Tipo de mensaje de prueba ('template' usa hello_world; 'text' envía texto libre) */
  tipo?: 'template' | 'text';

  /** Texto personalizado cuando tipo === 'text' */
  texto?: string;
}
