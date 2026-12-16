import {
  BadGatewayException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ComandaAdminClient } from './comanda-admin.client';

describe('ComandaAdminClient', () => {
  const client = new ComandaAdminClient();
  const fetchMock = jest.fn();
  const env = { ...process.env };

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
    process.env.COMANDA_API_URL = 'https://comanda.test/';
    process.env.COMANDA_ADMIN_API_KEY = 'svc-key';
  });

  afterAll(() => {
    process.env = env;
  });

  const reply = (status: number, body?: unknown) =>
    fetchMock.mockResolvedValueOnce(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

  const caught = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (err) {
      return err as HttpException;
    }
    throw new Error('se esperaba un error');
  };

  it('manda la credencial de servicio, el actor y el body a /comanda/v1/admin', async () => {
    reply(201, { code: 'K7P2-QX9M', expiresAt: '2026-12-16T18:15:00.000Z' });
    const res = await client.request('/businesses/abc/pairing-codes', {
      method: 'POST',
      body: { minutes: 15 },
      actor: 'eduardo',
    });

    expect(res).toEqual({
      code: 'K7P2-QX9M',
      expiresAt: '2026-12-16T18:15:00.000Z',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://comanda.test/comanda/v1/admin/businesses/abc/pairing-codes',
    );
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"minutes":15}');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer svc-key',
      'X-Admin-Actor': 'eduardo',
      'Content-Type': 'application/json',
    });
  });

  it('omite un actor que no cumple el formato', async () => {
    reply(200, []);
    await client.request('/businesses', { actor: 'con espacios' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).not.toHaveProperty('X-Admin-Actor');
  });

  it.each([
    ['sin URL', 'COMANDA_API_URL'],
    ['sin clave', 'COMANDA_ADMIN_API_KEY'],
  ])('%s: 503 sin llamar a comandas', async (_label, key) => {
    delete process.env[key];
    const err = await caught(client.request('/businesses'));
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reenvía status, mensaje y código de los errores de comandas', async () => {
    reply(404, {
      error: { code: 'NEGOCIO_NO_EXISTE', message: 'El negocio no existe' },
    });
    const err = await caught(client.request('/businesses/x'));
    expect(err.getStatus()).toBe(404);
    expect(err.getResponse()).toEqual({
      statusCode: 404,
      message: 'El negocio no existe',
      code: 'NEGOCIO_NO_EXISTE',
    });
  });

  it('reenvía un 429 de comandas', async () => {
    reply(429, { error: { code: 'DEMASIADAS', message: 'Espera un momento' } });
    const err = await caught(client.request('/businesses'));
    expect(err.getStatus()).toBe(429);
  });

  it.each([401, 403, 503])(
    'un %s de comandas (credencial de servicio) se vuelve 502, nunca 401',
    async (status) => {
      reply(status, {
        error: { code: 'NO_AUTORIZADO', message: 'No autorizado' },
      });
      const err = await caught(client.request('/businesses'));
      expect(err).toBeInstanceOf(BadGatewayException);
    },
  );

  it('comandas sin clave configurada: 502 con su mensaje', async () => {
    reply(503, {
      error: {
        code: 'ADMIN_NO_CONFIGURADO',
        message:
          'La administración remota no está configurada en este servidor',
      },
    });
    const err = await caught(client.request('/businesses'));
    expect(err).toBeInstanceOf(BadGatewayException);
    expect(err.message).toBe(
      'La administración remota no está configurada en este servidor',
    );
  });

  it('un 500 o una respuesta sin cuerpo de error: 502', async () => {
    reply(500);
    expect(await caught(client.request('/businesses'))).toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('servidor caído o timeout: 502 con mensaje legible', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const err = await caught(client.request('/businesses'));
    expect(err).toBeInstanceOf(BadGatewayException);
    expect(err.message).toBe('No se pudo contactar al servidor de comandas');
  });
});
