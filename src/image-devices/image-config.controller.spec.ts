import { ImageConfigController } from './image-config.controller';

describe('ImageConfigController', () => {
  const controller = new ImageConfigController();
  const env = { ...process.env };

  afterAll(() => {
    process.env = env;
  });

  it('entrega solo las dos direcciones, sin diagonal final ni credenciales', () => {
    process.env.IMAGES_PUBLIC_BASE_URL = 'https://fotos.test/';
    process.env.IMAGES_WORKER_URL = ' https://images.test// ';
    process.env.IMAGES_ADMIN_API_KEY = 'svc-key';

    // toEqual exacto: un campo de más aquí sería público.
    expect(controller.get()).toEqual({
      publicBaseUrl: 'https://fotos.test',
      workerUrl: 'https://images.test',
    });
  });

  it('sin configurar responde vacío en lugar de fallar', () => {
    delete process.env.IMAGES_PUBLIC_BASE_URL;
    delete process.env.IMAGES_WORKER_URL;
    expect(controller.get()).toEqual({ publicBaseUrl: '', workerUrl: '' });
  });
});
