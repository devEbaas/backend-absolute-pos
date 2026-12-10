import { createHarness, Harness, resetDb } from './helpers/harness';

// POST /demo-requests (público, formulario de absolute-systems-web) y la bandeja GET /admin/demo-requests.
// `contact` es opcional por ahora: la landing actual no lo manda y debe seguir recibiendo 201.
describe('Solicitudes de demo', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => resetDb(h.prisma));

  const create = (body: object) => h.http().post('/demo-requests').send(body);
  const base = { name: 'Marisol Iglesias', edition: 'cloud' };
  const CONTACT_MESSAGE =
    'El contacto debe ser un teléfono (al menos 7 dígitos) o un correo';

  it('sin contact (la landing actual): 201 y contact null', async () => {
    const res = await create({ ...base, businessName: 'La Esquina' }).expect(
      201,
    );
    expect(res.body).toMatchObject({
      name: 'Marisol Iglesias',
      businessName: 'La Esquina',
      edition: 'cloud',
      contact: null,
      contacted: false,
    });
    const row = await h.prisma.demoRequest.findUniqueOrThrow({
      where: { id: res.body.id },
    });
    expect(row.contact).toBeNull();
  });

  it('con teléfono: se guarda sin los espacios de los extremos', async () => {
    const res = await create({ ...base, contact: '  999 123 4567  ' }).expect(
      201,
    );
    expect(res.body.contact).toBe('999 123 4567');
    const row = await h.prisma.demoRequest.findUniqueOrThrow({
      where: { id: res.body.id },
    });
    expect(row.contact).toBe('999 123 4567');
  });

  it.each(['+52 (999) 123-45-67', '999.123.4567', 'ana@correo.com'])(
    'acepta %s',
    async (contact) => {
      const res = await create({ ...base, contact }).expect(201);
      expect(res.body.contact).toBe(contact);
    },
  );

  it.each(['', '   '])('contact vacío (%j): 400', async (contact) => {
    await create({ ...base, contact }).expect(400);
  });

  it.each(['asdf', '123456'])(
    'contact sin 7 dígitos ni @ (%s): 400 con mensaje en español',
    async (contact) => {
      const res = await create({ ...base, contact }).expect(400);
      expect(res.body.message).toContain(CONTACT_MESSAGE);
    },
  );

  it('contact de más de 200 caracteres: 400', async () => {
    await create({ ...base, contact: '9'.repeat(201) }).expect(400);
  });

  it('un campo desconocido sigue dando 400 (forbidNonWhitelisted)', async () => {
    await create({ ...base, foo: 'bar' }).expect(400);
  });

  it('GET /admin/demo-requests devuelve contact (string o null)', async () => {
    await create(base).expect(201);
    await create({ ...base, contact: 'ana@correo.com' }).expect(201);
    const res = await h
      .http()
      .get('/admin/demo-requests')
      .set('Authorization', `Bearer ${process.env.MASTER_API_KEY}`)
      .expect(200);
    const contacts = (res.body as { contact: string | null }[]).map(
      (r) => r.contact,
    );
    expect(contacts.sort()).toEqual(['ana@correo.com', null].sort());
  });
});
