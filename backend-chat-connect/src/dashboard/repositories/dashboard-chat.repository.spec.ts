import { describe, beforeEach, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { DashboardChatRepository } from './dashboard-chat.repository.js';

describe('DashboardChatRepository', () => {
  let repo: DashboardChatRepository;
  const mockQuery = vi.fn();
  const mockDataSource = { query: mockQuery } as unknown as DataSource;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new DashboardChatRepository(mockDataSource);
  });

  it('contarConversaciones cuenta por empresa y convierte el resultado a número', async () => {
    mockQuery.mockResolvedValueOnce([{ total: '5' }]);

    await expect(repo.contarConversaciones(7)).resolves.toBe(5);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('FROM public.conversacion');
    expect(sql).toContain('COUNT(*)::int');
    expect(params).toEqual([7]);
  });

  it('contarConversaciones retorna 0 cuando no hay filas', async () => {
    mockQuery.mockResolvedValueOnce([]);
    await expect(repo.contarConversaciones(7)).resolves.toBe(0);
  });

  it('contarMensajes cuenta los mensajes de la empresa', async () => {
    mockQuery.mockResolvedValueOnce([{ total: '42' }]);

    await expect(repo.contarMensajes(3)).resolves.toBe(42);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('FROM public.mensaje');
    expect(params).toEqual([3]);
  });

  it('distribucionModo separa conversaciones de IA y humano', async () => {
    mockQuery.mockResolvedValueOnce([{ ia: '8', humano: '2' }]);

    await expect(repo.distribucionModo(1)).resolves.toEqual({ ia: 8, humano: 2 });

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain("modo = 'ia'");
    expect(sql).toContain("modo = 'humano'");
    expect(params).toEqual([1]);
  });

  it('distribucionModo retorna ceros sin filas', async () => {
    mockQuery.mockResolvedValueOnce([]);
    await expect(repo.distribucionModo(1)).resolves.toEqual({ ia: 0, humano: 0 });
  });

  it('canalesAtencion mapea nombre y volumen usando el límite por defecto', async () => {
    mockQuery.mockResolvedValueOnce([
      { name: '+57 300 111 2233', amount: '9' },
      { name: 'whatsapp · meta', amount: null },
    ]);

    const res = await repo.canalesAtencion(1);

    expect(res).toEqual([
      { name: '+57 300 111 2233', amount: 9 },
      { name: 'whatsapp · meta', amount: 0 },
    ]);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('JOIN public.canal ca');
    expect(sql).toContain('ORDER BY amount DESC');
    expect(params).toEqual([1, 5]);
  });

  it('canalesAtencion respeta el límite recibido', async () => {
    mockQuery.mockResolvedValueOnce([]);

    await repo.canalesAtencion(4, 3);

    expect(mockQuery.mock.calls[0][1]).toEqual([4, 3]);
  });

  it('serieMensajesMensual agrupa por mes los últimos 12 meses', async () => {
    mockQuery.mockResolvedValueOnce([
      { ym: '2026-10', total: '12' },
      { ym: '2026-09', total: '7' },
    ]);

    const serie = await repo.serieMensajesMensual(1);

    expect(serie).toEqual([
      { ym: '2026-10', total: 12 },
      { ym: '2026-09', total: 7 },
    ]);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain("to_char(created_at, 'YYYY-MM')");
    expect(sql).toContain("interval '11 months'");
    expect(params).toEqual([1]);
  });
});
