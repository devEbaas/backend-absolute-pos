import { randomUUID } from 'crypto';
import {
  createHarness,
  Harness,
  login,
  resetDb,
  seedBusiness,
  seedUser,
  Seed,
} from './helpers/harness';

// POS 1.5.20 sincroniza `imageKey` (foto en R2). Los clientes que no lo
// conocen (POS 1.5.19, app móvil) siguen empujando sin la clave: eso no debe
// borrar la foto que subió otra terminal.
describe('imageKey de productos en sync', () => {
  let h: Harness;
  let seed: Seed;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());
  beforeEach(async () => {
    await resetDb(h.prisma);
    seed = await seedBusiness(h.prisma);
  });

  let tick = 0;
  const productPush = (extra: object = {}) => {
    tick += 1;
    const at = new Date(Date.UTC(2026, 11, 18, 12, 0, tick)).toISOString();
    return {
      uuid: randomUUID(),
      name: 'Cerveza',
      salePrice: 20,
      purchaseCost: 12,
      tipoVenta: 'UNIDAD',
      active: true,
      unitsPerPack: 1,
      createdAt: at,
      updatedAt: at,
      ...extra,
    };
  };
  const push = (products: object[]) =>
    h
      .http()
      .post('/sync/push')
      .set('Authorization', `Bearer ${seed.deviceKey}`)
      .send({ products });
  const storedKey = async (id: string) =>
    (await h.prisma.product.findUniqueOrThrow({ where: { id } })).imageKey;

  const KEY = 'products/abc_0123456789ab.webp';

  it('guarda imageKey y una actualización sin la clave la conserva', async () => {
    const uuid = randomUUID();
    const first = productPush({ uuid, imageKey: KEY });
    const created = await push([first]).expect(201);
    expect(created.body.accepted.products).toEqual([uuid]);
    expect(await storedKey(uuid)).toBe(KEY);

    const old = productPush({
      uuid,
      name: 'Cerveza oscura',
      createdAt: first.createdAt,
    });
    expect(old).not.toHaveProperty('imageKey');
    await push([old]).expect(201);
    expect(await storedKey(uuid)).toBe(KEY);
  });

  it('imageKey null quita la foto', async () => {
    const uuid = randomUUID();
    const first = productPush({ uuid, imageKey: KEY });
    await push([first]).expect(201);
    await push([
      productPush({ uuid, imageKey: null, createdAt: first.createdAt }),
    ]).expect(201);
    expect(await storedKey(uuid)).toBeNull();
  });

  it('un producto nuevo sin imageKey queda en null', async () => {
    const item = productPush();
    await push([item]).expect(201);
    expect(await storedKey(item.uuid)).toBeNull();
  });

  it('rechaza un imageKey que no es texto o es demasiado largo', async () => {
    await push([productPush({ imageKey: 5 })]).expect(400);
    await push([productPush({ imageKey: 'x'.repeat(181) })]).expect(400);
    expect(await h.prisma.product.count()).toBe(0);
  });

  it('el pull devuelve imageKey', async () => {
    const withPhoto = productPush({ imageKey: KEY });
    const without = productPush();
    await push([withPhoto, without]).expect(201);
    const pull = await h
      .http()
      .get('/sync/pull')
      .query({ since: '0', tables: 'products' })
      .set('Authorization', `Bearer ${seed.deviceKey}`)
      .expect(200);
    const byId = Object.fromEntries(
      (pull.body.products as { uuid: string; imageKey: unknown }[]).map((p) => [
        p.uuid,
        p.imageKey,
      ]),
    );
    expect(byId[withPhoto.uuid]).toBe(KEY);
    expect(byId[without.uuid]).toBeNull();
  });

  it('la app móvil recibe imageKey en /products/with-stock y un PATCH no lo borra', async () => {
    const ana = await login(
      h,
      seed,
      await seedUser(h.prisma, seed.business.id),
    );
    const withPhoto = productPush({ imageKey: KEY });
    await push([withPhoto]).expect(201);

    const list = await h
      .http()
      .get('/products/with-stock')
      .set('Authorization', ana.bearer)
      .expect(200);
    const row = (list.body as { id: string; imageKey: unknown }[]).find(
      (p) => p.id === withPhoto.uuid,
    );
    expect(row?.imageKey).toBe(KEY);

    const edited = await h
      .http()
      .patch(`/products/${withPhoto.uuid}`)
      .set('Authorization', ana.bearer)
      .send({ name: 'Cerveza oscura' })
      .expect(200);
    expect(edited.body.imageKey).toBe(KEY);
    expect(await storedKey(withPhoto.uuid)).toBe(KEY);
  });

  it('la app móvil guarda imageKey con PATCH y el escritorio lo recibe por pull', async () => {
    const ana = await login(
      h,
      seed,
      await seedUser(h.prisma, seed.business.id),
    );
    const item = productPush();
    await push([item]).expect(201);

    const patched = await h
      .http()
      .patch(`/products/${item.uuid}`)
      .set('Authorization', ana.bearer)
      .send({ imageKey: KEY })
      .expect(200);
    expect(patched.body.imageKey).toBe(KEY);
    expect(await storedKey(item.uuid)).toBe(KEY);

    const pull = await h
      .http()
      .get('/sync/pull')
      .query({ since: '0', tables: 'products' })
      .set('Authorization', `Bearer ${seed.deviceKey}`)
      .expect(200);
    const pulled = (
      pull.body.products as { uuid: string; imageKey: unknown }[]
    ).find((p) => p.uuid === item.uuid);
    expect(pulled?.imageKey).toBe(KEY);

    await h
      .http()
      .patch(`/products/${item.uuid}`)
      .set('Authorization', ana.bearer)
      .send({ imageKey: null })
      .expect(200);
    expect(await storedKey(item.uuid)).toBeNull();

    await h
      .http()
      .patch(`/products/${item.uuid}`)
      .set('Authorization', ana.bearer)
      .send({ imageKey: 'x'.repeat(181) })
      .expect(400);
  });
});
