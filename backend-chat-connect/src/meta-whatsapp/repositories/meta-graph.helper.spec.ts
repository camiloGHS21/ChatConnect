import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MetaGraphError,
  debugToken,
  exchangeCodeForToken,
  fetchApp,
  fetchWabaSubscribedApps,
  registerPhoneOnCloudApi,
  requestPhoneVerificationCode,
  sendTestWhatsAppMessage,
  subscribeAppToWaba,
  verifyPhoneCode,
} from './meta-graph.helper.js';

const base = { accessToken: 'TOKEN-SECRETO', apiVersion: 'v21.0' };
const respuesta = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

describe('meta-graph.helper', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const ultimaLlamada = () => {
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    return { url: new URL(url as string), init: init as RequestInit & { headers: Record<string, string> } };
  };

  it('solicita el código por SMS/VOICE enviando el token solo en la cabecera', async () => {
    fetchMock.mockResolvedValue(respuesta({ success: true }));
    await expect(
      requestPhoneVerificationCode({ ...base, phoneNumberId: '123', codeMethod: 'VOICE', language: 'es' }),
    ).resolves.toBe(true);
    const { url, init } = ultimaLlamada();
    expect(url.pathname).toBe('/v21.0/123/request_code');
    expect(url.search).toBe('');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer TOKEN-SECRETO');
    expect(JSON.parse(init.body as string)).toEqual({ code_method: 'VOICE', language: 'es' });
  });

  it('valida el OTP con verify_code', async () => {
    fetchMock.mockResolvedValue(respuesta({ success: true }));
    await expect(verifyPhoneCode({ ...base, phoneNumberId: '123', code: '123456' })).resolves.toBe(true);
    const { url, init } = ultimaLlamada();
    expect(url.pathname).toBe('/v21.0/123/verify_code');
    expect(JSON.parse(init.body as string)).toEqual({ code: '123456' });
  });

  it('registra el número con messaging_product y PIN', async () => {
    fetchMock.mockResolvedValue(respuesta({ success: true }));
    await registerPhoneOnCloudApi({ ...base, phoneNumberId: '123', pin: '654321' });
    const { url, init } = ultimaLlamada();
    expect(url.pathname).toBe('/v21.0/123/register');
    expect(JSON.parse(init.body as string)).toEqual({ messaging_product: 'whatsapp', pin: '654321' });
  });

  it('suscribe la app al WABA y lista las apps suscritas', async () => {
    fetchMock.mockResolvedValueOnce(respuesta({ success: true }));
    await expect(subscribeAppToWaba({ ...base, wabaId: '999' })).resolves.toBe(true);
    expect(ultimaLlamada().url.pathname).toBe('/v21.0/999/subscribed_apps');
    expect(ultimaLlamada().init.method).toBe('POST');

    fetchMock.mockResolvedValueOnce(respuesta({ data: [{ whatsapp_business_api_data: { id: '1', name: 'ChatConnect' } }] }));
    await expect(fetchWabaSubscribedApps({ ...base, wabaId: '999' })).resolves.toEqual([{ id: '1', name: 'ChatConnect' }]);
    expect(ultimaLlamada().init.method).toBe('GET');
  });

  it('envía la plantilla hello_world o texto libre', async () => {
    fetchMock.mockResolvedValue(respuesta({ messages: [{ id: 'wamid.X' }] }));
    const plantilla = await sendTestWhatsAppMessage({ ...base, phoneNumberId: '123', to: '573001112233', tipo: 'template' });
    expect(plantilla.wamid).toBe('wamid.X');
    expect(JSON.parse(ultimaLlamada().init.body as string)).toMatchObject({
      to: '573001112233',
      type: 'template',
      template: { name: 'hello_world', language: { code: 'en_US' } },
    });

    await sendTestWhatsAppMessage({ ...base, phoneNumberId: '123', to: '573001112233', tipo: 'text', texto: '  Hola  ' });
    expect(JSON.parse(ultimaLlamada().init.body as string)).toMatchObject({ type: 'text', text: { body: 'Hola' } });
  });

  it('intercambia el código de Embedded Signup por query y exige token en la respuesta', async () => {
    fetchMock.mockResolvedValueOnce(respuesta({ access_token: 'NUEVO' }));
    await expect(exchangeCodeForToken({ code: 'C', appId: 'APP', appSecret: 'SEC', apiVersion: 'v21.0' })).resolves.toBe('NUEVO');
    const { url, init } = ultimaLlamada();
    expect(url.pathname).toBe('/v21.0/oauth/access_token');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: 'APP', client_secret: 'SEC', code: 'C' });
    expect(init.headers.Authorization).toBeUndefined();

    fetchMock.mockResolvedValueOnce(respuesta({}));
    await expect(
      exchangeCodeForToken({ code: 'C', appId: 'APP', appSecret: 'SEC', apiVersion: 'v21.0' }),
    ).rejects.toBeInstanceOf(MetaGraphError);
  });

  it('manda APP_ID|APP_SECRET en la cabecera para el diagnóstico (nunca en la URL)', async () => {
    fetchMock.mockResolvedValueOnce(respuesta({ id: 'APP', name: 'Mi app' }));
    await fetchApp({ appId: 'APP', appSecret: 'SEC', apiVersion: 'v21.0' });
    expect(ultimaLlamada().init.headers.Authorization).toBe('Bearer APP|SEC');
    expect(ultimaLlamada().url.search).not.toContain('SEC');

    fetchMock.mockResolvedValueOnce(respuesta({ data: { is_valid: true, scopes: ['a'] } }));
    await expect(debugToken({ inputToken: 'T', appId: 'APP', appSecret: 'SEC', apiVersion: 'v21.0' })).resolves.toMatchObject({
      is_valid: true,
    });
    expect(ultimaLlamada().url.searchParams.get('input_token')).toBe('T');
    expect(ultimaLlamada().url.search).not.toContain('SEC');
  });

  it('convierte los errores de Meta en MetaGraphError con el detalle, sin filtrar el token', async () => {
    fetchMock.mockResolvedValue(
      respuesta({ error: { message: 'Código incorrecto', code: 136024, error_subcode: 2388001, fbtrace_id: 'TR' } }, 400),
    );
    const error = await verifyPhoneCode({ ...base, phoneNumberId: '1', code: '000000' }).catch((e) => e);
    expect(error).toBeInstanceOf(MetaGraphError);
    expect(error).toMatchObject({ status: 400, metaCode: 136024, metaSubcode: 2388001, traceId: 'TR', message: 'Código incorrecto' });
    expect(error.message).not.toContain('TOKEN-SECRETO');
  });

  it('prefiere error_user_msg y reporta fallos de red como status 0', async () => {
    fetchMock.mockResolvedValueOnce(respuesta({ error: { message: 'técnico', error_user_msg: 'Para el usuario' } }, 400));
    await expect(verifyPhoneCode({ ...base, phoneNumberId: '1', code: '1' })).rejects.toMatchObject({ message: 'Para el usuario' });

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(verifyPhoneCode({ ...base, phoneNumberId: '1', code: '1' })).rejects.toMatchObject({ status: 0 });
  });
});
