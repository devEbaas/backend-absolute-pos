import { generateKeyPairSync } from 'crypto';
import { createHarness, Harness, resetDb } from './helpers/harness';

// Consola multi-app (fase 2 · B2): licencias offline y demos llevan `app`.
// Sin `app` todo se comporta como antes (Absolute POS), para no romper las
// instalaciones ni el sitio público que ya existen.
describe('Multi-app: licencias offline y demos por app', () => {
  let h: Harness;
  const HW = 'A1B2C3D4E5F6A7B8C9D0E1F2A3B4C5D6';
  const admin = () => `Bearer ${process.env.MASTER_API_KEY}`;

  beforeAll(async () => {
    // approve firma con una llave Ed25519; una de usar y tirar para la prueba.
    const { privateKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    process.env.OFFLINE_LICENSE_PRIVATE_KEY =
      Buffer.from(privateKey).toString('base64');
    h = await createHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => resetDb(h.prisma));

  const requestLicense = (body: object) =>
    h.http().post('/offline-licenses/request').send(body);

  it('sin app: la solicitud es de Absolute POS (clientes anteriores)', async () => {
    const res = await requestLicense({ hardwareId: HW }).expect(201);
    expect(res.body.app).toBe('absolute-pos');
  });

  it('la misma PC puede pedir licencia de POS y de Comanda por separado', async () => {
    await requestLicense({ hardwareId: HW }).expect(201);
    const comanda = await requestLicense({
      hardwareId: HW,
      app: 'absolute-comanda',
    }).expect(201);
    expect(comanda.body.app).toBe('absolute-comanda');
    expect(await h.prisma.offlineLicenseRequest.count()).toBe(2);

    // Pedirla otra vez en la misma app es idempotente.
    const again = await requestLicense({
      hardwareId: HW.toLowerCase(),
      app: 'absolute-comanda',
    }).expect(201);
    expect(again.body.id).toBe(comanda.body.id);
  });

  it('app desconocida: 400', async () => {
    await requestLicense({ hardwareId: HW, app: 'otra' }).expect(400);
  });

  it('el estado público se consulta por app; sin ?app= es el de POS', async () => {
    const pos = await requestLicense({ hardwareId: HW }).expect(201);
    await requestLicense({ hardwareId: HW, app: 'absolute-comanda' }).expect(
      201,
    );
    await h
      .http()
      .post(`/admin/offline-license-requests/${pos.body.id}/approve`)
      .set('Authorization', admin())
      .expect(201);

    const posStatus = await h
      .http()
      .get(`/offline-licenses/status/${HW}`)
      .expect(200);
    expect(posStatus.body.status).toBe('approved');

    const comandaStatus = await h
      .http()
      .get(`/offline-licenses/status/${HW}?app=absolute-comanda`)
      .expect(200);
    expect(comandaStatus.body).toEqual({ status: 'pending', licenseKey: null });

    await h.http().get(`/offline-licenses/status/${HW}?app=otra`).expect(400);
  });

  it('la bandeja admin filtra por ?app= y ?status= juntos', async () => {
    await requestLicense({ hardwareId: HW }).expect(201);
    await requestLicense({ hardwareId: HW, app: 'absolute-comanda' }).expect(
      201,
    );
    const all = await h
      .http()
      .get('/admin/offline-license-requests')
      .set('Authorization', admin())
      .expect(200);
    expect(all.body).toHaveLength(2);

    const comanda = await h
      .http()
      .get(
        '/admin/offline-license-requests?status=pending&app=absolute-comanda',
      )
      .set('Authorization', admin())
      .expect(200);
    expect(comanda.body).toHaveLength(1);
    expect(comanda.body[0].app).toBe('absolute-comanda');
  });

  it('demos: app opcional al crear y filtro ?app= en la bandeja', async () => {
    const base = { name: 'Ana', edition: 'offline', contact: '999 123 4567' };
    const pos = await h.http().post('/demo-requests').send(base).expect(201);
    expect(pos.body.app).toBe('absolute-pos');
    await h
      .http()
      .post('/demo-requests')
      .send({ ...base, app: 'absolute-comanda' })
      .expect(201);

    const res = await h
      .http()
      .get('/admin/demo-requests?contacted=false&app=absolute-comanda')
      .set('Authorization', admin())
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].app).toBe('absolute-comanda');
  });

  it('GET /admin/apps cuenta pendientes por app', async () => {
    await requestLicense({ hardwareId: HW, app: 'absolute-comanda' }).expect(
      201,
    );
    const res = await h
      .http()
      .get('/admin/apps')
      .set('Authorization', admin())
      .expect(200);
    const bySlug = Object.fromEntries(
      (
        res.body.apps as {
          slug: string;
          stats: { licensesToApprove: number };
        }[]
      ).map((a) => [a.slug, a.stats]),
    );
    expect(bySlug['absolute-comanda'].licensesToApprove).toBe(1);
    expect(bySlug['absolute-pos'].licensesToApprove).toBe(0);
  });
});
