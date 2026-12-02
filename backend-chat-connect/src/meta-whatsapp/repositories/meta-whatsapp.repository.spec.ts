import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as graph from './meta-graph.helper.js';
import { MetaGraphError } from './meta-graph.helper.js';
import { MetaWhatsappRepository } from './meta-whatsapp.repository.js';

// typeorm no carga sus decoradores bajo Vitest en este entorno (falla igual empresa.controller.spec);
// la fachada solo necesita un doble del repositorio del canal.
vi.mock('./meta-canal.repository.js', () => ({ MetaCanalRepository: class {} }));
vi.mock('./meta-graph.helper.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./meta-graph.helper.js')>();
  return {
    ...real,
    exchangeCodeForToken: vi.fn(),
    fetchPhoneNumberDetails: vi.fn(),
    fetchWabaPhoneNumbers: vi.fn(),
    fetchWabaSubscribedApps: vi.fn(),
    registerPhoneOnCloudApi: vi.fn(),
    requestPhoneVerificationCode: vi.fn(),
    sendTestWhatsAppMessage: vi.fn(),
    subscribeAppToWaba: vi.fn(),
    verifyPhoneCode: vi.fn(),
  };
});

const g = vi.mocked(graph);
const NUMEROS = [
  { id: 'PH1', display_phone_number: '+57 300 111 2233', code_verification_status: 'NOT_VERIFIED' },
  { id: 'PH2', display_phone_number: '+57 310 999 8877', code_verification_status: 'VERIFIED' },
];

describe('MetaWhatsappRepository', () => {
  const obtener = vi.fn();
  const guardar = vi.fn();
  const anotar = vi.fn();
  const ejecutar = vi.fn();
  let repo: MetaWhatsappRepository;
  const canal = (configuracion: Record<string, unknown> = {}) => ({
    id: 4, empresaId: 7, phoneNumberId: 'PH1', wabaId: 'WABA', estado: 'pendiente', configuracion,
  });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('JWT_SECRET', 'secreto-de-prueba');
    vi.stubEnv('META_APP_ID', 'APP');
    vi.stubEnv('META_APP_SECRET', 'SEC');
    vi.stubEnv('META_EMBEDDED_SIGNUP_CONFIG_ID', 'CFG');
    vi.stubEnv('META_PERMANENT_TOKEN', 'TOKEN-ENV');
    vi.stubEnv('META_WABA_ID', 'WABA');
    vi.stubEnv('META_WEBHOOK_VERIFY_TOKEN', 'VERIFY');
    vi.stubEnv('META_API_VERSION', '21.0');
    vi.stubEnv('META_BUSINESS_ID', '');
    repo = new MetaWhatsappRepository({ obtener, guardar, anotar } as never, { ejecutar } as never);
  });
  afterEach(() => vi.unstubAllEnvs());

  describe('configuración pública', () => {
    it('expone app_id y config_id (nunca el secreto) y normaliza la versión', () => {
      const cfg = repo.obtenerConfigPublica();
      expect(cfg).toEqual({ app_id: 'APP', embedded_signup_config_id: 'CFG', api_version: 'v21.0', webhook_path: '/meta-whatsapp/webhook', listo: true, faltantes: [] });
      expect(JSON.stringify(cfg)).not.toContain('SEC');
      expect(JSON.stringify(cfg)).not.toContain('VERIFY');
    });

    it('lista las variables que faltan en el .env', () => {
      vi.stubEnv('META_APP_ID', '');
      vi.stubEnv('META_APP_SECRET', '');
      expect(repo.obtenerConfigPublica()).toMatchObject({ listo: false, faltantes: ['META_APP_ID', 'META_APP_SECRET'] });
    });
  });

  describe('flujo OTP → registro → webhooks → prueba', () => {
    beforeEach(() => obtener.mockResolvedValue(canal()));

    it('solicita el código con método y lenguaje validados, usando el token del .env', async () => {
      g.requestPhoneVerificationCode.mockResolvedValue(true);
      const r = await repo.solicitarCodigo(7, { code_method: 'sms' as 'SMS' });
      expect(r).toMatchObject({ success: true, metodo: 'SMS' });
      expect(g.requestPhoneVerificationCode).toHaveBeenCalledWith({
        phoneNumberId: 'PH1', accessToken: 'TOKEN-ENV', apiVersion: 'v21.0', codeMethod: 'SMS', language: 'es',
      });
      expect(anotar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ codigo_metodo: 'SMS' }));
    });

    it.each([
      [{ code_method: 'WHATSAPP' as 'SMS' }],
      [{ code_method: 'SMS' as const, language: 'español' }],
    ])('rechaza parámetros inválidos %j sin llamar a Meta', async (dto) => {
      await expect(repo.solicitarCodigo(7, dto)).rejects.toThrow(BadRequestException);
      expect(g.requestPhoneVerificationCode).not.toHaveBeenCalled();
    });

    it('exige un OTP de 6 dígitos (acepta 123-456) y refresca el estado real', async () => {
      await expect(repo.verificarCodigo(7, { code: '12345' })).rejects.toThrow(BadRequestException);
      g.verifyPhoneCode.mockResolvedValue(true);
      g.fetchPhoneNumberDetails.mockResolvedValue({ id: 'PH1', code_verification_status: 'VERIFIED', verified_name: 'Mi Tienda' });
      const r = await repo.verificarCodigo(7, { code: '123-456' });
      expect(g.verifyPhoneCode).toHaveBeenCalledWith(expect.objectContaining({ code: '123456' }));
      expect(r).toEqual({ success: true, code_verification_status: 'VERIFIED' });
      expect(anotar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ verificado: true, code_verification_status: 'VERIFIED' }));
    });

    it('conserva la verificación aunque falle la consulta posterior a Meta', async () => {
      g.verifyPhoneCode.mockResolvedValue(true);
      g.fetchPhoneNumberDetails.mockRejectedValue(new MetaGraphError('caído', 500));
      await expect(repo.verificarCodigo(7, { code: '123456' })).resolves.toMatchObject({ success: true });
    });

    it('registra con PIN de 6 dígitos, activa el canal y no guarda el PIN', async () => {
      await expect(repo.registrar(7, { pin: '123' })).rejects.toThrow(BadRequestException);
      g.registerPhoneOnCloudApi.mockResolvedValue(true);
      await expect(repo.registrar(7, { pin: '246810' })).resolves.toEqual({ success: true });
      expect(g.registerPhoneOnCloudApi).toHaveBeenCalledWith(expect.objectContaining({ pin: '246810' }));
      expect(anotar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ registrado: true }), 'activo');
      expect(JSON.stringify(anotar.mock.calls)).not.toContain('246810');
    });

    it('suscribe los webhooks y confirma contra la lista de apps del WABA', async () => {
      g.subscribeAppToWaba.mockResolvedValue(true);
      g.fetchWabaSubscribedApps.mockResolvedValue([{ id: 'APP', name: 'ChatConnect' }]);
      await expect(repo.suscribirWebhooks(7)).resolves.toMatchObject({ success: true, confirmada: true });
      g.fetchWabaSubscribedApps.mockResolvedValue([{ id: 'OTRA' }]);
      await expect(repo.suscribirWebhooks(7)).resolves.toMatchObject({ confirmada: false });
    });

    it('envía el mensaje de prueba normalizando el destino y validando su largo', async () => {
      await expect(repo.enviarPrueba(7, { to: '123' })).rejects.toThrow(BadRequestException);
      g.sendTestWhatsAppMessage.mockResolvedValue({ wamid: 'wamid.X', raw: {} });
      const r = await repo.enviarPrueba(7, { to: '+57 300-111-2233' });
      expect(r).toEqual({ success: true, wamid: 'wamid.X', tipo: 'template', to: '573001112233' });
      expect(anotar).toHaveBeenCalledWith(expect.anything(), { ultima_prueba: expect.objectContaining({ wamid: 'wamid.X' }) });
    });

    it('usa siempre el token del .env en los pasos del flujo (nunca uno guardado en la BD)', async () => {
      obtener.mockResolvedValue(canal({ access_token_enc: 'valor-heredado', access_token: 'otro' }));
      g.requestPhoneVerificationCode.mockResolvedValue(true);
      await repo.solicitarCodigo(7, { code_method: 'SMS' });
      expect(g.requestPhoneVerificationCode).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'TOKEN-ENV' }));
    });

    it('exige vincular el número antes de cualquier paso', async () => {
      obtener.mockResolvedValue(null);
      await expect(repo.registrar(7, { pin: '123456' })).rejects.toThrow(/vincula el número/);
    });

    it('traduce errores de Meta: 4xx → 400 (nunca 401) y 5xx/red → 502', async () => {
      g.verifyPhoneCode.mockRejectedValueOnce(new MetaGraphError('Token vencido', 401, 190));
      await expect(repo.verificarCodigo(7, { code: '123456' })).rejects.toMatchObject({ status: 400 });
      g.verifyPhoneCode.mockRejectedValueOnce(new MetaGraphError('caído', 0));
      await expect(repo.verificarCodigo(7, { code: '123456' })).rejects.toBeInstanceOf(BadGatewayException);
    });
  });

  describe('vincular', () => {
    beforeEach(() => {
      obtener.mockResolvedValue(null);
      g.fetchWabaPhoneNumbers.mockResolvedValue(NUMEROS);
      guardar.mockResolvedValue(canal());
    });

    it('intercambia el code de Embedded Signup, lo usa solo para ubicar el número y NO lo guarda (RNF-05)', async () => {
      g.exchangeCodeForToken.mockResolvedValue('TOKEN-NUEVO');
      await repo.vincular(7, { code: ' CODE ', phone_number: '+573109998877' });
      expect(g.exchangeCodeForToken).toHaveBeenCalledWith({ code: 'CODE', appId: 'APP', appSecret: 'SEC', apiVersion: 'v21.0' });
      expect(g.fetchWabaPhoneNumbers).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'TOKEN-NUEVO' }));
      expect(guardar.mock.calls[0][1]).toMatchObject({ phoneNumberId: 'PH2', wabaId: 'WABA', appId: 'APP' });
      expect(JSON.stringify(guardar.mock.calls)).not.toContain('TOKEN-NUEVO');
      expect(guardar.mock.calls[0][1].config).not.toHaveProperty('access_token_enc');
    });

    it('un access_token manual tampoco se persiste', async () => {
      await repo.vincular(7, { phone_number_id: 'PH1', access_token: 'TOKEN-MANUAL' });
      expect(g.fetchWabaPhoneNumbers).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'TOKEN-MANUAL' }));
      expect(JSON.stringify(guardar.mock.calls)).not.toContain('TOKEN-MANUAL');
    });

    it('con el token del .env no lo guarda en la base de datos', async () => {
      await repo.vincular(7, { phone_number_id: 'PH1' });
      expect(g.fetchWabaPhoneNumbers).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'TOKEN-ENV', wabaId: 'WABA' }));
      expect(guardar.mock.calls[0][1].config).not.toHaveProperty('access_token_enc');
      expect(JSON.stringify(guardar.mock.calls)).not.toContain('TOKEN-ENV');
    });

    it('rechaza un phone_number_id que no pertenece al WABA y devuelve los candidatos', async () => {
      const error = await repo.vincular(7, { phone_number_id: 'AJENO' }).catch((e) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.getResponse().candidatos).toHaveLength(2);
      expect(guardar).not.toHaveBeenCalled();
    });

    it('sin indicar número y con varios en el WABA, no adivina', async () => {
      await expect(repo.vincular(7, {})).rejects.toThrow(BadRequestException);
    });

    it('con un solo número en el WABA lo toma automáticamente', async () => {
      g.fetchWabaPhoneNumbers.mockResolvedValue([NUMEROS[0]]);
      await repo.vincular(7, {});
      expect(guardar.mock.calls[0][1]).toMatchObject({ phoneNumberId: 'PH1' });
    });

    it('exige META_APP_ID/META_APP_SECRET para intercambiar un code', async () => {
      vi.stubEnv('META_APP_SECRET', '');
      await expect(repo.vincular(7, { code: 'C' })).rejects.toThrow(/META_APP_ID y META_APP_SECRET/);
      expect(g.exchangeCodeForToken).not.toHaveBeenCalled();
    });

    it('si llega un pin, registra el número al terminar de vincular', async () => {
      obtener.mockResolvedValueOnce(null).mockResolvedValue(canal());
      g.registerPhoneOnCloudApi.mockResolvedValue(true);
      await repo.vincular(7, { phone_number_id: 'PH1', pin: '123456' });
      expect(g.registerPhoneOnCloudApi).toHaveBeenCalledWith(expect.objectContaining({ pin: '123456', phoneNumberId: 'PH1' }));
    });
  });

  describe('estado', () => {
    it('sin canal indica vincular como siguiente paso', async () => {
      obtener.mockResolvedValue(null);
      await expect(repo.obtenerEstado(7)).resolves.toMatchObject({ canal: null, siguiente_paso: 'vincular' });
    });

    it('calcula el avance del flujo', async () => {
      obtener.mockResolvedValue(canal({ verificado: true, registrado: true }));
      const estado = await repo.obtenerEstado(7);
      expect(estado.pasos).toMatchObject({ vinculado: true, verificado: true, registrado: true, webhooks_suscritos: false, webhook_recibido: false });
      expect(estado.siguiente_paso).toBe('suscribir-webhooks');
    });
  });
});
