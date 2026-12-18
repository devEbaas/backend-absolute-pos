import { hashPassword } from '../src/common/password.util';
import { firstDueOnOrAfter, todayIn } from '../src/billing/billing-schedule';
import { ComandaAdminClient } from '../src/comanda-admin/comanda-admin.client';
import {
  createHarness,
  Harness,
  login,
  resetDb,
  seedBusiness,
  seedUser,
} from './helpers/harness';

// Cobranza informativa (admin móvil): plan de pago y pagos por negocio.
// Fechas relativas a "hoy" en America/Mexico_City para que la prueba no
// caduque.
describe('Billing: pagos por negocio (informativo)', () => {
  let h: Harness;
  let bearer: string;

  const today = todayIn();
  const [ty, tm] = today.split('-').map(Number);
  /** YYYY-MM-15 desplazado `delta` meses desde el mes actual. */
  const fifteenth = (delta: number) => {
    const idx = ty * 12 + (tm - 1) + delta;
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    return `${y}-${String(m).padStart(2, '0')}-15`;
  };

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());
  beforeEach(async () => {
    await resetDb(h.prisma);
    await h.prisma.platformAdmin.create({
      data: {
        username: 'root',
        name: 'Root',
        passwordHash: await hashPassword('clave-root'),
      },
    });
    const res = await h
      .http()
      .post('/platform-admin/login')
      .send({ identifier: 'root', password: 'clave-root' })
      .expect(201);
    bearer = `Bearer ${res.body.token}`;
  });

  const account = (app: string, id: string) =>
    `/admin/billing/accounts/${app}/${id}`;

  /** Plan mensual día 15 que empezó hace 3 meses (3 o 4 vencimientos pasados). */
  const putPlan = (id: string, body: object = {}) =>
    h
      .http()
      .put(`${account('absolute-pos', id)}/plan`)
      .set('Authorization', bearer)
      .send({
        amount: 450,
        frequency: 'monthly',
        dueDay: 15,
        startDate: fifteenth(-3),
        contactName: 'Luis',
        contactPhone: '999 123 4567',
        ...body,
      });

  const pay = (id: string, body: object) =>
    h
      .http()
      .post(`${account('absolute-pos', id)}/payments`)
      .set('Authorization', bearer)
      .send(body);

  it('sin token, o con la master key: 401', async () => {
    const { business } = await seedBusiness(h.prisma);
    await h.http().get(account('absolute-pos', business.id)).expect(401);
    await h
      .http()
      .get(account('absolute-pos', business.id))
      .set('Authorization', `Bearer ${process.env.MASTER_API_KEY}`)
      .expect(401);
  });

  it('negocio sin plan: no_plan y sin pagos', async () => {
    const { business } = await seedBusiness(h.prisma);
    const res = await h
      .http()
      .get(account('absolute-pos', business.id))
      .set('Authorization', bearer)
      .expect(200);
    expect(res.body.plan).toBeNull();
    expect(res.body.status.status).toBe('no_plan');
    expect(res.body.payments).toEqual([]);
  });

  it('crear plan POS: toma el nombre del negocio y calcula el estado', async () => {
    const { business } = await seedBusiness(h.prisma);
    const res = await putPlan(business.id, { businessName: 'Otro' }).expect(
      200,
    );
    expect(res.body.plan).toMatchObject({
      businessName: 'Tienda Norte',
      amount: '450.00',
      currency: 'MXN',
      frequency: 'monthly',
      dueDay: 15,
      reminderDays: 3,
      contactPhone: '999 123 4567',
      createdBy: 'root',
    });
    expect(res.body.status.status).toBe('overdue');
    expect(res.body.suggestedPayment.coversFrom).toBe(fifteenth(-3));
  });

  it('validaciones: app desconocida, negocio inexistente, campos extra o inválidos', async () => {
    const { business } = await seedBusiness(h.prisma);
    await h
      .http()
      .get(account('absolute-agro', business.id))
      .set('Authorization', bearer)
      .expect(400);
    await putPlan('00000000-0000-4000-8000-000000000000').expect(404);
    await putPlan('no-es-uuid').expect(404);
    await putPlan(business.id, { currency: 'USD' }).expect(400);
    await putPlan(business.id, { frequency: 'biweekly' }).expect(400);
    await putPlan(business.id, { dueDay: 32 }).expect(400);
    await putPlan(business.id, { startDate: '2026-02-30' }).expect(400);
    await putPlan(business.id, { contactPhone: '12345' }).expect(400);
  });

  it('sin startDate: el próximo vencimiento desde hoy', async () => {
    const { business } = await seedBusiness(h.prisma);
    const res = await putPlan(business.id, { startDate: undefined }).expect(
      200,
    );
    expect(res.body.plan.startDate).toBe(
      firstDueOnOrAfter('monthly', 15, today),
    );
    expect(['current', 'due_soon']).toContain(res.body.status.status);
  });

  it('Comanda: acepta el nombre que manda el admin sin llamar a comandas', async () => {
    const spy = jest.spyOn(ComandaAdminClient.prototype, 'request');
    const res = await h
      .http()
      .put(`${account('absolute-comanda', 'cmd-123')}/plan`)
      .set('Authorization', bearer)
      .send({
        businessName: 'Pizzería Centro',
        amount: 300,
        frequency: 'yearly',
        dueDay: 1,
      })
      .expect(200);
    expect(res.body.app).toBe('absolute-comanda');
    expect(res.body.plan.businessName).toBe('Pizzería Centro');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('pago sin plan: 404', async () => {
    const { business } = await seedBusiness(h.prisma);
    await pay(business.id, { amount: 450 }).expect(404);
  });

  it('pagar lo sugerido deja al corriente; pagar de más deja adelantado', async () => {
    const { business } = await seedBusiness(h.prisma);
    const plan = await putPlan(business.id).expect(200);
    const { coversFrom, periods, amount } = plan.body.suggestedPayment;

    const caughtUp = await pay(business.id, {
      amount: Number(amount),
      coversFrom,
      periods,
      method: 'transfer',
      reference: 'SPEI 1',
    }).expect(201);
    expect(caughtUp.body.status.overduePeriods).toBe(0);
    expect(['current', 'due_soon']).toContain(caughtUp.body.status.status);
    expect(caughtUp.body.payments[0]).toMatchObject({
      amount: amount,
      periods,
      coversFrom,
      method: 'transfer',
      recordedBy: 'root',
      voidedAt: null,
    });

    // Sin coversFrom: el primero sin pagar. 3 periodos a futuro.
    const ahead = await pay(business.id, { amount: 1350, periods: 3 }).expect(
      201,
    );
    expect(ahead.body.status.status).toBe('ahead');
    expect(ahead.body.status.periodsAhead).toBeGreaterThanOrEqual(3);
  });

  it('no deja pagar dos veces el mismo periodo, ni una fecha que no vence', async () => {
    const { business } = await seedBusiness(h.prisma);
    await putPlan(business.id).expect(200);
    await pay(business.id, { amount: 450, coversFrom: fifteenth(-3) }).expect(
      201,
    );
    const dup = await pay(business.id, {
      amount: 900,
      coversFrom: fifteenth(-3),
      periods: 2,
    }).expect(409);
    expect(dup.body.message).toContain(fifteenth(-2));
    const bad = await pay(business.id, {
      amount: 450,
      coversFrom: fifteenth(-2).replace(/-15$/, '-16'),
    }).expect(400);
    expect(bad.body.message).toContain(fifteenth(-2));
  });

  it('anular: deja de contar, queda en el historial, y no se anula dos veces', async () => {
    const { business } = await seedBusiness(h.prisma);
    await putPlan(business.id).expect(200);
    const paid = await pay(business.id, {
      amount: 450,
      coversFrom: fifteenth(-3),
    }).expect(201);
    const before = paid.body.status.overduePeriods;
    const id = paid.body.payments[0].id;

    const voided = await h
      .http()
      .post(`/admin/billing/payments/${id}/void`)
      .set('Authorization', bearer)
      .send({ reason: 'Registrado dos veces' })
      .expect(200);
    expect(voided.body.status.overduePeriods).toBe(before + 1);
    expect(voided.body.payments[0]).toMatchObject({
      voidedBy: 'root',
      voidReason: 'Registrado dos veces',
    });
    expect(voided.body.payments[0].voidedAt).not.toBeNull();

    await h
      .http()
      .post(`/admin/billing/payments/${id}/void`)
      .set('Authorization', bearer)
      .send({})
      .expect(409);
    // Ya anulado, el periodo se puede volver a registrar.
    await pay(business.id, { amount: 450, coversFrom: fifteenth(-3) }).expect(
      201,
    );
  });

  it('summary: un renglón por negocio con plan, filtrable por app', async () => {
    const a = await seedBusiness(h.prisma, { slug: 'a' });
    await seedBusiness(h.prisma, { slug: 'b' }); // sin plan: no aparece
    await putPlan(a.business.id).expect(200);
    await h
      .http()
      .put(`${account('absolute-comanda', 'cmd-1')}/plan`)
      .set('Authorization', bearer)
      .send({ businessName: 'C', amount: 100, frequency: 'monthly', dueDay: 1 })
      .expect(200);

    const all = await h
      .http()
      .get('/admin/billing/summary')
      .set('Authorization', bearer)
      .expect(200);
    expect(all.body).toHaveLength(2);

    const pos = await h
      .http()
      .get('/admin/billing/summary?app=absolute-pos')
      .set('Authorization', bearer)
      .expect(200);
    expect(pos.body).toEqual([
      expect.objectContaining({
        businessId: a.business.id,
        status: 'overdue',
      }),
    ]);
  });

  it('NUNCA bloquea: con pagos vencidos el negocio sigue iniciando sesión', async () => {
    const seed = await seedBusiness(h.prisma);
    const user = await seedUser(h.prisma, seed.business.id);
    const res = await putPlan(seed.business.id).expect(200);
    expect(res.body.status.status).toBe('overdue');
    const session = await login(h, seed, user);
    expect(session.token).toBeTruthy();
  });
});
