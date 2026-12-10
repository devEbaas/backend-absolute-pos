import {
  createHarness,
  Harness,
  resetDb,
  seedBusiness,
  seedUser,
  Seed,
} from './helpers/harness';

// Límite de intentos (src/common/throttle/throttle.ts) y headers de seguridad (helmet, src/app.setup.ts). El resto de
// las e2e corre con THROTTLE_DISABLED=true (test/setup-env.ts); aquí se prende. El contador vive en memoria de la app,
// así que cada prueba arranca su propio harness para partir de cero.
describe('Límite de intentos y headers de seguridad', () => {
  let h: Harness;
  let seed: Seed;
  const previous = process.env.THROTTLE_DISABLED;

  beforeAll(() => {
    process.env.THROTTLE_DISABLED = 'false';
  });
  afterAll(() => {
    process.env.THROTTLE_DISABLED = previous;
  });
  beforeEach(async () => {
    h = await createHarness();
    await resetDb(h.prisma);
    seed = await seedBusiness(h.prisma);
  });
  afterEach(() => h.close());

  const THROTTLED =
    'Demasiados intentos. Espera un momento e inténtalo de nuevo.';

  const deviceLogin = (username: string) =>
    h
      .http()
      .post('/auth/login')
      .set('Authorization', `Bearer ${seed.deviceKey}`)
      .send({ username, password: 'mal' });

  it('POST /auth/login: 10 intentos por dispositivo + usuario, el 11º es 429 en español', async () => {
    await seedUser(h.prisma, seed.business.id);
    for (let i = 0; i < 10; i++) {
      await deviceLogin('ana').expect(401);
    }
    const res = await deviceLogin('ana').expect(429);
    expect(res.body.message).toBe(THROTTLED);
  });

  it('POST /auth/login: bloquear a un usuario no bloquea a otro del mismo dispositivo', async () => {
    await seedUser(h.prisma, seed.business.id);
    for (let i = 0; i < 10; i++) {
      await deviceLogin('ana').expect(401);
    }
    await deviceLogin('ana').expect(429);
    await deviceLogin('beto').expect(401);
  });

  it('POST /auth/login sin API key válida: 401, nunca llega al contador', async () => {
    for (let i = 0; i < 15; i++) {
      await h
        .http()
        .post('/auth/login')
        .set('Authorization', 'Bearer no-existe')
        .send({ username: 'ana', password: 'mal' })
        .expect(401);
    }
  });

  it('POST /business-admin/login: 5 intentos por negocio + usuario, el 6º es 429', async () => {
    const attempt = () =>
      h.http().post('/business-admin/login').send({
        businessSlug: seed.business.slug,
        username: 'dueno',
        password: 'mal',
      });
    for (let i = 0; i < 5; i++) {
      await attempt().expect(401);
    }
    await attempt().expect(429);
  });

  it('POST /devices/pair: 10 intentos por IP, el 11º es 429', async () => {
    const attempt = () =>
      h.http().post('/devices/pair').send({
        slug: seed.business.slug,
        pairingCode: 'AAAAAAAAAA',
        deviceName: 'CAJA-9',
      });
    for (let i = 0; i < 10; i++) {
      const res = await attempt();
      expect(res.status).not.toBe(429);
    }
    await attempt().expect(429);
  });

  it('GET /sync/pull no tiene límite (el worker del desktop lo llama en ráfagas)', async () => {
    for (let i = 0; i < 120; i++) {
      await h
        .http()
        .get('/sync/pull?tables=products')
        .set('Authorization', `Bearer ${seed.deviceKey}`)
        .expect(200);
    }
  });

  it('helmet: headers de seguridad, CORP cross-origin para los dashboards', async () => {
    const res = await h.http().get('/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
