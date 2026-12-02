import { BadRequestException, Injectable } from '@nestjs/common';
import {
  EmbeddedSignupDto,
  RegisterNumberDto,
  RequestVerificationCodeDto,
  SendTestMessageDto,
  VerifyCodeDto,
} from '../dto/meta-whatsapp.dto.js';
import { leerMetaEnv, variablesFaltantes } from '../config/meta-env.js';
import type { CanalModel } from '../models/meta-whatsapp.model.js';
import { MetaCanalRepository } from './meta-canal.repository.js';
import { MetaDiagnosticoRepository } from './meta-diagnostico.repository.js';
import {
  exchangeCodeForToken,
  fetchPhoneNumberDetails,
  fetchWabaPhoneNumbers,
  fetchWabaSubscribedApps,
  registerPhoneOnCloudApi,
  requestPhoneVerificationCode,
  sendTestWhatsAppMessage,
  subscribeAppToWaba,
  verifyPhoneCode,
} from './meta-graph.helper.js';
import { llamarMeta } from './meta-http-error.js';

const soloDigitos = (valor: unknown) => String(valor ?? '').replace(/\D/g, '');
const ahora = () => new Date().toISOString();

/**
 * Fachada del flujo de verificación de WhatsApp en Meta Cloud API.
 * Orden: vincular → solicitar código → verificar código → registrar (PIN) →
 * suscribir webhooks → mensaje de prueba. Cada paso queda anotado en `canal.configuracion`.
 */
@Injectable()
export class MetaWhatsappRepository {
  constructor(
    private readonly canales: MetaCanalRepository,
    private readonly diagnostico: MetaDiagnosticoRepository,
  ) {}

  /** Datos públicos para que el frontend lance Embedded Signup. Nunca incluye secretos. */
  obtenerConfigPublica() {
    const env = leerMetaEnv();
    const faltantes = variablesFaltantes(env);
    return {
      app_id: env.appId || null,
      embedded_signup_config_id: env.embeddedSignupConfigId || null,
      api_version: env.apiVersion,
      // Ruta que se pega en Meta > WhatsApp > Configuración > Webhooks (el token está en .env, no se expone).
      webhook_path: '/meta-whatsapp/webhook',
      listo: faltantes.length === 0,
      faltantes,
    };
  }

  async obtenerEstado(empresaId: number) {
    const canal = await this.canales.obtener(empresaId);
    const cfg = canal?.configuracion ?? {};
    const pasos = {
      vinculado: Boolean(canal?.phoneNumberId),
      codigo_solicitado: Boolean(cfg.codigo_solicitado_at),
      verificado: Boolean(cfg.verificado || cfg.code_verification_status === 'VERIFIED'),
      registrado: Boolean(cfg.registrado),
      webhooks_suscritos: Boolean(cfg.webhooks_suscritos),
      webhook_recibido: Boolean(cfg.ultimo_webhook),
      prueba_enviada: Boolean(cfg.ultima_prueba),
    };
    const orden: Array<[keyof typeof pasos, string]> = [
      ['vinculado', 'vincular'],
      ['verificado', 'solicitar-codigo / verificar-codigo'],
      ['registrado', 'registrar'],
      ['webhooks_suscritos', 'suscribir-webhooks'],
      ['prueba_enviada', 'mensaje-prueba'],
    ];
    return {
      canal: canal ? this.publico(canal) : null,
      pasos,
      siguiente_paso: orden.find(([paso]) => !pasos[paso])?.[1] ?? null,
    };
  }

  /**
   * Vincula el número a la empresa: Embedded Signup (code) o manualmente (WABA + token).
   * RNF-05: ningún token de Meta se guarda en la base de datos. El token que llegue por `code` o
   * `access_token` se usa solo en esta petición para ubicar el número; los demás pasos usan
   * META_PERMANENT_TOKEN del .env.
   */
  async vincular(empresaId: number, dto: EmbeddedSignupDto) {
    const env = leerMetaEnv();
    const canal = await this.canales.obtener(empresaId);

    let token = '';
    if (dto.code?.trim()) {
      if (!env.appId || !env.appSecret) {
        throw new BadRequestException('Faltan META_APP_ID y META_APP_SECRET en el .env del backend para intercambiar el código');
      }
      token = await llamarMeta(() =>
        exchangeCodeForToken({ code: dto.code!.trim(), appId: env.appId, appSecret: env.appSecret, apiVersion: env.apiVersion }),
      );
    } else if (dto.access_token?.trim()) {
      token = dto.access_token.trim();
    } else {
      token = env.permanentToken;
    }
    if (!token) throw new BadRequestException('No hay token de Meta: configura META_PERMANENT_TOKEN o envía code/access_token');

    const wabaId = dto.waba_id?.trim() || canal?.wabaId || env.wabaId;
    if (!wabaId) throw new BadRequestException('Falta el WABA ID (waba_id o META_WABA_ID)');

    const numeros = await llamarMeta(() => fetchWabaPhoneNumbers({ wabaId, accessToken: token, apiVersion: env.apiVersion }));
    const pedidoId = dto.phone_number_id?.trim();
    const pedidoNumero = soloDigitos(dto.phone_number);
    const elegido = pedidoId
      ? numeros.find((n) => n.id === pedidoId)
      : pedidoNumero
        ? numeros.find((n) => soloDigitos(n.display_phone_number) === pedidoNumero)
        : numeros.length === 1
          ? numeros[0]
          : undefined;
    if (!elegido) {
      throw new BadRequestException({
        error: 'No se pudo determinar el número dentro del WABA. Indica phone_number_id o phone_number.',
        code: 'META_PHONE_NOT_FOUND',
        candidatos: numeros.map((n) => ({ phone_number_id: n.id, phone_number: n.display_phone_number })),
      });
    }

    await this.canales.guardar(empresaId, {
      phoneNumberId: elegido.id,
      phoneNumber: elegido.display_phone_number ?? dto.phone_number ?? null,
      wabaId,
      businessAccountId: dto.business_account_id?.trim() || env.businessId || null,
      appId: env.appId || null,
      config: {
        verified_name: elegido.verified_name,
        code_verification_status: elegido.code_verification_status,
        quality_rating: elegido.quality_rating,
        name_status: elegido.name_status,
        platform_type: elegido.platform_type,
        vinculado_at: ahora(),
      },
    });

    const pin = dto.pin?.trim();
    if (pin) await this.registrar(empresaId, { pin });
    return this.obtenerEstado(empresaId);
  }

  /** Paso 1: Meta envía el OTP de 6 dígitos por SMS o llamada. */
  async solicitarCodigo(empresaId: number, dto: RequestVerificationCodeDto) {
    const metodo = String(dto.code_method ?? 'SMS').toUpperCase();
    if (metodo !== 'SMS' && metodo !== 'VOICE') {
      throw new BadRequestException('code_method debe ser SMS o VOICE');
    }
    const idioma = dto.language?.trim() || 'es';
    if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(idioma)) {
      throw new BadRequestException('language no es válido (ej. es, es_CO, en_US)');
    }
    const { canal, token, apiVersion } = await this.contexto(empresaId);
    const success = await llamarMeta(() =>
      requestPhoneVerificationCode({ phoneNumberId: canal.phoneNumberId!, accessToken: token, apiVersion, codeMethod: metodo, language: idioma }),
    );
    await this.canales.anotar(canal, { codigo_solicitado_at: ahora(), codigo_metodo: metodo });
    return { success, metodo, mensaje: `Meta envió el código de 6 dígitos por ${metodo === 'SMS' ? 'SMS' : 'llamada de voz'}` };
  }

  /** Paso 2: valida el OTP de 6 dígitos. */
  async verificarCodigo(empresaId: number, dto: VerifyCodeDto) {
    const code = soloDigitos(dto.code);
    if (code.length !== 6) throw new BadRequestException('El código de verificación debe tener 6 dígitos');
    const { canal, token, apiVersion } = await this.contexto(empresaId);
    const success = await llamarMeta(() => verifyPhoneCode({ phoneNumberId: canal.phoneNumberId!, accessToken: token, apiVersion, code }));

    // Refresca el estado real que reporta Meta; si esa consulta falla no se pierde la verificación.
    const detalle = await fetchPhoneNumberDetails({ phoneNumberId: canal.phoneNumberId!, accessToken: token, apiVersion }).catch(() => null);
    await this.canales.anotar(canal, {
      verificado: success,
      verificado_at: ahora(),
      code_verification_status: detalle?.code_verification_status ?? (success ? 'VERIFIED' : undefined),
      verified_name: detalle?.verified_name ?? canal.configuracion?.verified_name,
    });
    return { success, code_verification_status: detalle?.code_verification_status ?? null };
  }

  /** Paso 3: registra el número en Cloud API con el PIN de dos pasos (el PIN no se guarda). */
  async registrar(empresaId: number, dto: RegisterNumberDto) {
    const pin = soloDigitos(dto.pin);
    if (pin.length !== 6) throw new BadRequestException('El PIN de verificación en dos pasos debe tener 6 dígitos');
    const { canal, token, apiVersion } = await this.contexto(empresaId);
    const success = await llamarMeta(() => registerPhoneOnCloudApi({ phoneNumberId: canal.phoneNumberId!, accessToken: token, apiVersion, pin }));
    if (success) await this.canales.anotar(canal, { registrado: true, registrado_at: ahora() }, 'activo');
    return { success };
  }

  /** Paso 4: suscribe la app a los webhooks del WABA y confirma que quedó activa. */
  async suscribirWebhooks(empresaId: number) {
    const { canal, token, apiVersion, wabaId } = await this.contexto(empresaId);
    if (!wabaId) throw new BadRequestException('Falta el WABA ID (vincula el número con waba_id o define META_WABA_ID)');
    const success = await llamarMeta(() => subscribeAppToWaba({ wabaId, accessToken: token, apiVersion }));
    const apps = await fetchWabaSubscribedApps({ wabaId, accessToken: token, apiVersion }).catch(() => null);
    const appId = leerMetaEnv().appId;
    const confirmada = apps ? (appId ? apps.some((a) => a.id === appId) : apps.length > 0) : null;
    if (success) await this.canales.anotar(canal, { webhooks_suscritos: true, webhooks_suscritos_at: ahora() });
    return { success, confirmada, apps: apps ?? [] };
  }

  /** Paso 5: mensaje de prueba (plantilla hello_world o texto libre). */
  async enviarPrueba(empresaId: number, dto: SendTestMessageDto) {
    const to = soloDigitos(dto.to);
    if (to.length < 8 || to.length > 15) {
      throw new BadRequestException('El número de destino debe incluir código de país (8 a 15 dígitos)');
    }
    const tipo = dto.tipo === 'text' ? 'text' : 'template';
    const { canal, token, apiVersion } = await this.contexto(empresaId);
    const { wamid } = await llamarMeta(() =>
      sendTestWhatsAppMessage({ phoneNumberId: canal.phoneNumberId!, accessToken: token, apiVersion, to, tipo, texto: dto.texto }),
    );
    await this.canales.anotar(canal, { ultima_prueba: { wamid, tipo, at: ahora() } });
    return { success: Boolean(wamid), wamid, tipo, to };
  }

  /** Verifica contra Meta que APP_ID, APP_SECRET, token y WABA sean coherentes. */
  async diagnosticar(empresaId: number) {
    const canal = await this.canales.obtener(empresaId);
    return this.diagnostico.ejecutar({ wabaId: canal?.wabaId });
  }

  private async contexto(empresaId: number) {
    const env = leerMetaEnv();
    const canal = await this.canales.obtener(empresaId);
    if (!canal?.phoneNumberId) {
      throw new BadRequestException('Primero vincula el número de WhatsApp (POST /meta-whatsapp/vincular)');
    }
    const token = env.permanentToken;
    if (!token) throw new BadRequestException('No hay token de Meta: configura META_PERMANENT_TOKEN en el .env del backend');
    return { canal, token, apiVersion: env.apiVersion, wabaId: canal.wabaId || env.wabaId };
  }

  private publico(canal: CanalModel) {
    return {
      id: Number(canal.id),
      phone_number: canal.phoneNumber ?? null,
      phone_number_id: canal.phoneNumberId ?? null,
      waba_id: canal.wabaId ?? null,
      estado: canal.estado,
      configuracion: canal.configuracion ?? {},
    };
  }
}
