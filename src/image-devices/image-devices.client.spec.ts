import {
  BadGatewayException,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ImageDevicesClient } from './image-devices.client';

describe('ImageDevicesClient', () => {
  const client = new ImageDevicesClient();
  const fetchMock = jest.fn();
  const env = { ...process.env };

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
    process.env.IMAGES_WORKER_URL = 'https://images.test/';
    process.env.IMAGES_ADMIN_API_KEY = 'svc-key';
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

  it('manda la credencial de servicio a /admin del Worker', async () => {
    reply(201, { code: 'K7P2QX9M', expiresAt: '2026-12-18T18:10:00.000Z' });
    const res = await client.request('/activation-codes', { method: 'POST' });

    expect(res).toEqual({
      code: 'K7P2QX9M',
      expiresAt: '2026-12-18T18:10:00.000Z',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://images.test/admin/activation-codes');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer svc-key' });
  });

  it('sin configuración responde 503 y no llama al Worker', async () => {
    process.env.IMAGES_ADMIN_API_KEY = '';
    const err = await caught(client.request('/devices'));
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([401, 403, 503])(
    'un %i del Worker es problema de la credencial de servicio: 502, no 401',
    async (status) => {
      reply(status, { error: 'Credencial de administración inválida' });
      const err = await caught(client.request('/devices'));
      expect(err).toBeInstanceOf(BadGatewayException);
      expect(err.message).toContain('IMAGES_ADMIN_API_KEY');
    },
  );

  it('reenvía los errores 4xx del Worker con su mensaje', async () => {
    reply(404, { error: 'Terminal no encontrada' });
    const err = await caught(
      client.request('/devices/x/revoke', { method: 'POST' }),
    );
    expect(err.getStatus()).toBe(404);
    expect(err.getResponse()).toEqual({
      statusCode: 404,
      message: 'Terminal no encontrada',
    });
  });

  it('un 5xx o una red caída se vuelven 502', async () => {
    reply(500, { error: 'Error interno' });
    expect(await caught(client.request('/devices'))).toBeInstanceOf(
      BadGatewayException,
    );
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect(await caught(client.request('/devices'))).toBeInstanceOf(
      BadGatewayException,
    );
  });
});
