import { afterEach, describe, expect, it, vi } from 'vitest';
import apiServices from './api';

afterEach(() => vi.unstubAllGlobals());

describe('reportesMensualesApi.cerrar', () => {
  it.each([[true], [false]])('sends the carry-over choice (%s) in the request body', async (acumular) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    await apiServices.reportesMensualesApi.cerrar('2026-11', acumular);

    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/reportes\/mensual\/2026-11\/cerrar\/?$/);
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ acumular_saldo: acumular });
  });
});
