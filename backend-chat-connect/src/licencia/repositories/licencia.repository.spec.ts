import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LicenciaRepository } from './licencia.repository.js';

const DIA = 86_400_000;

describe('LicenciaRepository', () => {
  const repo = { findOne: vi.fn(), findOneOrFail: vi.fn() };
  const dataSource = { query: vi.fn() };
  const servidor = { canjear: vi.fn(), liberar: vi.fn() };
  let licencias: LicenciaRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('LICENCIA_SERVIDOR_URL', 'https://licencias.example.com');
    vi.stubEnv('LICENCIA_APP_KEY', 'clave');
    vi.stubEnv('LICENCIA_DIAS', '30');
    licencias = new LicenciaRepository(repo as any, dataSource as any, servidor as any);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('sin servidor configurado no exige licencia', async () => {
    vi.stubEnv('LICENCIA_SERVIDOR_URL', '');
    await expect(licencias.estado(1)).resolves.toMatchObject({ aplica: false, activa: true });
    expect(repo.findOne).not.toHaveBeenCalled();
  });

  it('marca vencida una licencia pasada y vigente una futura', async () => {
    repo.findOne.mockResolvedValue({ vence_en: new Date(Date.now() - DIA) });
    await expect(licencias.estado(1)).resolves.toMatchObject({ activa: false, diasRestantes: 0 });
    repo.findOne.mockResolvedValue({ vence_en: new Date(Date.now() + 10 * DIA) });
    await expect(licencias.estado(2)).resolves.toMatchObject({ activa: true, diasRestantes: 10 });
  });

  it('sin fecha, o con pago único, la empresa no vence', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(licencias.estado(3)).resolves.toMatchObject({ activa: true, venceEn: null, diasRestantes: null });
    repo.findOne.mockResolvedValue({ vence_en: new Date(Date.now() + 36_500 * DIA) });
    await expect(licencias.estado(4)).resolves.toMatchObject({ activa: true, diasRestantes: null });
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('activar gasta el código y suma los días', async () => {
    servidor.canjear.mockResolvedValue({ redemptionId: 'r1', codeId: 'c1', terms: null });
    dataSource.query.mockResolvedValue([{ vence_en: new Date(Date.now() + 30 * DIA) }]);
    repo.findOne.mockResolvedValue({ vence_en: new Date(Date.now() + 30 * DIA) });

    await expect(licencias.activar(1, ' AB-12 ', 'a@example.com', '1.1.1.1')).resolves.toMatchObject({ activa: true });
    expect(servidor.canjear).toHaveBeenCalledWith('AB-12', 'a@example.com', '1.1.1.1');
    expect(dataSource.query.mock.calls[0][1]).toEqual([1, 0, 30, 'c1']);
    expect(servidor.liberar).not.toHaveBeenCalled();
  });

  it('devuelve el código si no se pudo guardar la renovación', async () => {
    servidor.canjear.mockResolvedValue({ redemptionId: 'r1', codeId: 'c1', terms: null });
    dataSource.query.mockRejectedValue(new Error('sin base'));

    await expect(licencias.activar(1, 'AB-12', 'a@example.com', 'ip')).rejects.toThrow('sin base');
    expect(servidor.liberar).toHaveBeenCalledWith('r1');
  });
});
